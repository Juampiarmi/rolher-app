-- =====================================================================
-- RolHer App · Esquema completo de Supabase (PostgreSQL)
-- Ejecutar completo en: Supabase → SQL Editor → New query → Run.
-- Es idempotente: se puede volver a correr sin romper datos existentes.
-- Para una base ya creada, correr solo las migraciones pendientes de
-- supabase/migrations/ (002, 003, 004…): el resultado es el mismo.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Unidades de negocio
-- ---------------------------------------------------------------------
create table if not exists public.unidades (
  id         smallserial primary key,
  nombre     text not null unique check (nombre = upper(btrim(nombre)) and length(nombre) between 2 and 30),
  activa     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ESTRUCTURA: gastos fijos compartidos (contador, impuestos generales, seguros)
-- que no deben ensuciar la rentabilidad de los autos ni del hotel.
insert into public.unidades (nombre) values ('UBER'), ('TRY'), ('HOTEL'), ('ESTRUCTURA')
on conflict (nombre) do nothing;

-- ---------------------------------------------------------------------
-- 2. Vehículos (flota)
--    Patente: formato viejo (AAA999) o Mercosur (AA999AA), sin espacios ni guiones.
-- ---------------------------------------------------------------------
create table if not exists public.vehiculos (
  id                  uuid primary key default gen_random_uuid(),
  patente             text not null unique
                        check (patente ~ '^([A-Z]{3}[0-9]{3}|[A-Z]{2}[0-9]{3}[A-Z]{2})$'),
  marca               text not null check (length(btrim(marca)) > 0),
  modelo              text not null check (length(btrim(modelo)) > 0),
  anio                smallint check (anio between 1980 and 2100),
  unidad              text not null references public.unidades (nombre) on update cascade,
  km_actual           integer check (km_actual >= 0),
  service_km_proximo  integer check (service_km_proximo >= 0),
  vtv_vencimiento     date,
  seguro_vencimiento  date,
  activo              boolean not null default true,
  created_at          timestamptz not null default now()
);

create index if not exists vehiculos_unidad_idx on public.vehiculos (unidad);

-- ---------------------------------------------------------------------
-- 3. Movimientos (ingresos y egresos)
--    Reglas de negocio blindadas en la base, además de la UI:
--      * monto siempre positivo (el signo lo da `tipo`)
--      * solo un INGRESO con TARJETA puede financiarse en 3 o 6 cuotas
-- ---------------------------------------------------------------------
create table if not exists public.movimientos (
  id           uuid primary key default gen_random_uuid(),
  fecha        date not null,
  unidad       text not null references public.unidades (nombre) on update cascade,
  tipo         text not null check (tipo in ('INGRESO', 'EGRESO')),
  categoria    text not null check (length(btrim(categoria)) > 0),
  monto        numeric(14, 2) not null check (monto > 0),
  medio_pago   text not null default 'EFECTIVO'
                 check (medio_pago in ('EFECTIVO', 'TRANSFERENCIA', 'MERCADO_PAGO', 'TARJETA')),
  cuotas       smallint not null default 1 check (cuotas in (1, 3, 6)),
  vehiculo_id  uuid references public.vehiculos (id) on delete set null,
  descripcion  text,
  created_at   timestamptz not null default now(),
  constraint movimientos_cuotas_solo_tarjeta_ingreso
    check (cuotas = 1 or (tipo = 'INGRESO' and medio_pago = 'TARJETA'))
);

create index if not exists movimientos_fecha_idx    on public.movimientos (fecha desc);
create index if not exists movimientos_unidad_idx   on public.movimientos (unidad);
create index if not exists movimientos_vehiculo_idx on public.movimientos (vehiculo_id);

-- ---------------------------------------------------------------------
-- 4. Plan de cuotas (cobros pendientes de ventas en cuotas)
-- ---------------------------------------------------------------------
create table if not exists public.plan_cuotas (
  id                 uuid primary key default gen_random_uuid(),
  movimiento_id      uuid not null references public.movimientos (id) on delete cascade,
  numero             smallint not null check (numero >= 1),
  total_cuotas       smallint not null check (total_cuotas in (3, 6)),
  monto              numeric(14, 2) not null check (monto > 0),
  fecha_vencimiento  date not null,
  estado             text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'COBRADA')),
  fecha_cobro        date,
  created_at         timestamptz not null default now(),
  unique (movimiento_id, numero),
  check (numero <= total_cuotas),
  check ((estado = 'COBRADA') = (fecha_cobro is not null))
);

create index if not exists plan_cuotas_venc_idx on public.plan_cuotas (fecha_vencimiento) where estado = 'PENDIENTE';

-- ---------------------------------------------------------------------
-- 5. Trigger: genera el plan de cuotas al registrar un cobro en tarjeta 3/6 cuotas.
--    La última cuota absorbe el redondeo para que la suma sea exacta al centavo.
--    Vencimientos mensuales a partir del mes siguiente a la fecha del movimiento.
-- ---------------------------------------------------------------------
create or replace function public.fn_generar_plan_cuotas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_base  numeric(14, 2);
  v_monto numeric(14, 2);
  i       smallint;
begin
  if new.medio_pago <> 'TARJETA' or new.cuotas not in (3, 6) then
    return new;
  end if;

  v_base := trunc(new.monto / new.cuotas, 2);

  for i in 1..new.cuotas loop
    v_monto := case when i = new.cuotas then new.monto - v_base * (new.cuotas - 1) else v_base end;
    insert into public.plan_cuotas (movimiento_id, numero, total_cuotas, monto, fecha_vencimiento)
    values (new.id, i, new.cuotas, v_monto, (new.fecha + make_interval(months => i))::date)
    on conflict (movimiento_id, numero) do nothing;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_generar_plan_cuotas on public.movimientos;
create trigger trg_generar_plan_cuotas
  after insert on public.movimientos
  for each row execute function public.fn_generar_plan_cuotas();

-- ---------------------------------------------------------------------
-- 6. Reglas de negocio agregadas (idempotentes)
--    * ESTRUCTURA no tiene vehículos.
--    * Un movimiento con vehículo: nunca en ESTRUCTURA; si es INGRESO,
--      solo en UBER o TRY (rentabilidad neta por patente).
--    NOT VALID: se aplican a todo lo nuevo o editado sin bloquear la
--    migración si ya hubiera filas históricas fuera de regla.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vehiculos_unidad_no_estructura') then
    alter table public.vehiculos
      add constraint vehiculos_unidad_no_estructura check (unidad <> 'ESTRUCTURA') not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'movimientos_vehiculo_regla') then
    alter table public.movimientos
      add constraint movimientos_vehiculo_regla check (
        vehiculo_id is null
        or (unidad <> 'ESTRUCTURA' and (tipo = 'EGRESO' or unidad in ('UBER', 'TRY')))
      ) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Seguridad: solo usuarios autenticados (Supabase Auth)
--    * RLS activo en todas las tablas, políticas únicamente para `authenticated`.
--    * Se revocan además los permisos de tabla del rol `anon`: aunque alguien
--      agregue por error una política permisiva, el anónimo no puede leer ni escribir.
-- ---------------------------------------------------------------------
alter table public.unidades    enable row level security;
alter table public.vehiculos   enable row level security;
alter table public.movimientos enable row level security;
alter table public.plan_cuotas enable row level security;

revoke all on table public.unidades, public.vehiculos, public.movimientos, public.plan_cuotas from anon;

-- Políticas viejas (permitían anon)
drop policy if exists unidades_select  on public.unidades;
drop policy if exists vehiculos_all    on public.vehiculos;
drop policy if exists movimientos_all  on public.movimientos;
drop policy if exists plan_cuotas_all  on public.plan_cuotas;

drop policy if exists unidades_select_auth on public.unidades;
create policy unidades_select_auth on public.unidades
  for select to authenticated using (true);

drop policy if exists vehiculos_all_auth on public.vehiculos;
create policy vehiculos_all_auth on public.vehiculos
  for all to authenticated using (true) with check (true);

drop policy if exists movimientos_all_auth on public.movimientos;
create policy movimientos_all_auth on public.movimientos
  for all to authenticated using (true) with check (true);

drop policy if exists plan_cuotas_all_auth on public.plan_cuotas;
create policy plan_cuotas_all_auth on public.plan_cuotas
  for all to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------
-- 8. Realtime para la flota (alta de vehículos en vivo)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vehiculos'
  ) then
    alter publication supabase_realtime add table public.vehiculos;
  end if;
end $$;

-- =====================================================================
-- 9. Edición y eliminación con trazabilidad (= migración 003)
-- =====================================================================

-- 1. Columnas de trazabilidad
alter table public.movimientos add column if not exists creado_por        uuid;
alter table public.movimientos add column if not exists creado_por_email  text;
alter table public.movimientos add column if not exists updated_at        timestamptz;
alter table public.movimientos add column if not exists editado_por       uuid;
alter table public.movimientos add column if not exists editado_por_email text;

-- 2. Generación del plan de cuotas (lógica única, usada al crear y al editar)
create or replace function public.fn_crear_plan_cuotas(
  p_movimiento_id uuid, p_monto numeric, p_cuotas smallint, p_fecha date
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_base  numeric(14, 2);
  v_monto numeric(14, 2);
  i       smallint;
begin
  if p_cuotas not in (3, 6) then
    return;
  end if;
  v_base := trunc(p_monto / p_cuotas, 2);
  for i in 1..p_cuotas loop
    -- La última cuota absorbe el redondeo: la suma es exacta al centavo.
    v_monto := case when i = p_cuotas then p_monto - v_base * (p_cuotas - 1) else v_base end;
    insert into public.plan_cuotas (movimiento_id, numero, total_cuotas, monto, fecha_vencimiento)
    values (p_movimiento_id, i, p_cuotas, v_monto, (p_fecha + make_interval(months => i))::date)
    on conflict (movimiento_id, numero) do nothing;
  end loop;
end;
$$;

create or replace function public.fn_generar_plan_cuotas()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.medio_pago = 'TARJETA' and new.cuotas in (3, 6) then
    perform public.fn_crear_plan_cuotas(new.id, new.monto, new.cuotas, new.fecha);
  end if;
  return new;
end;
$$;

-- 3. Sellos de autoría: la base los completa con el usuario de la sesión
create or replace function public.fn_movimientos_autoria()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := nullif(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'INSERT' then
    new.creado_por        := v_uid;
    new.creado_por_email  := v_email;
    new.updated_at        := null;
    new.editado_por       := null;
    new.editado_por_email := null;
  else
    -- Inmutables al editar
    new.id               := old.id;
    new.created_at       := old.created_at;
    new.creado_por       := old.creado_por;
    new.creado_por_email := old.creado_por_email;
    new.updated_at        := now();
    new.editado_por       := v_uid;
    new.editado_por_email := v_email;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_movimientos_autoria on public.movimientos;
create trigger trg_movimientos_autoria
  before insert or update on public.movimientos
  for each row execute function public.fn_movimientos_autoria();

-- 4. Integridad del plan de cuotas al editar
create or replace function public.fn_sincronizar_plan_cuotas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_cobradas integer;
begin
  if (new.monto, new.cuotas, new.fecha, new.medio_pago, new.tipo)
     is not distinct from (old.monto, old.cuotas, old.fecha, old.medio_pago, old.tipo) then
    return new; -- cambió solo descripción, categoría, unidad o patente: el plan sigue válido
  end if;

  select count(*) into v_cobradas
  from public.plan_cuotas
  where movimiento_id = new.id and estado = 'COBRADA';

  if v_cobradas > 0 then
    raise exception using
      errcode = 'P0001',
      message = format(
        'Esta venta tiene %s cuota(s) ya cobrada(s): no se puede cambiar monto, cuotas, fecha, medio de pago ni tipo. '
        || 'Volvé esas cuotas a "pendiente" en Cuotas o cargá un movimiento de ajuste.', v_cobradas);
  end if;

  delete from public.plan_cuotas where movimiento_id = new.id;
  if new.medio_pago = 'TARJETA' and new.cuotas in (3, 6) then
    perform public.fn_crear_plan_cuotas(new.id, new.monto, new.cuotas, new.fecha);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sincronizar_plan_cuotas on public.movimientos;
create trigger trg_sincronizar_plan_cuotas
  after update on public.movimientos
  for each row execute function public.fn_sincronizar_plan_cuotas();

-- 5. Auditoría inmutable
create table if not exists public.auditoria (
  id             bigserial primary key,
  tabla          text not null,
  registro_id    uuid not null,
  accion         text not null check (accion in ('UPDATE', 'DELETE')),
  datos_antes    jsonb not null,
  datos_despues  jsonb,
  usuario        uuid,
  usuario_email  text,
  created_at     timestamptz not null default now()
);

create index if not exists auditoria_registro_idx on public.auditoria (registro_id, created_at desc);

-- security definer: escribe en auditoria aunque el usuario no tenga permiso de insert.
create or replace function public.fn_auditar_movimientos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.auditoria (tabla, registro_id, accion, datos_antes, datos_despues, usuario, usuario_email)
  values (
    tg_table_name,
    old.id,
    tg_op,
    to_jsonb(old),
    case when tg_op = 'UPDATE' then to_jsonb(new) end,
    auth.uid(),
    nullif(auth.jwt() ->> 'email', '')
  );
  return coalesce(new, old);
end;
$$;

revoke all on function public.fn_auditar_movimientos() from public, anon, authenticated;

drop trigger if exists trg_auditar_movimientos on public.movimientos;
create trigger trg_auditar_movimientos
  after update or delete on public.movimientos
  for each row execute function public.fn_auditar_movimientos();

-- Solo lectura para usuarios autenticados; nadie puede editar ni borrar el historial.
alter table public.auditoria enable row level security;
revoke all on table public.auditoria from anon;
revoke insert, update, delete, truncate on table public.auditoria from authenticated;
grant select on table public.auditoria to authenticated;

drop policy if exists auditoria_select_auth on public.auditoria;
create policy auditoria_select_auth on public.auditoria
  for select to authenticated using (true);

-- =====================================================================
-- 10. Categorías editables, "Retiro de socio" y traspasos entre cajas (= migración 004)
-- =====================================================================
-- 1. Sellos de autoría genéricos (mismo criterio que movimientos)
create or replace function public.fn_sellar_autoria()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := nullif(auth.jwt() ->> 'email', '');
begin
  if tg_op = 'INSERT' then
    new.creado_por        := v_uid;
    new.creado_por_email  := v_email;
    new.updated_at        := null;
    new.editado_por       := null;
    new.editado_por_email := null;
  else
    new.id               := old.id;
    new.created_at       := old.created_at;
    new.creado_por       := old.creado_por;
    new.creado_por_email := old.creado_por_email;
    new.updated_at        := now();
    new.editado_por       := v_uid;
    new.editado_por_email := v_email;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Categorías
-- ---------------------------------------------------------------------
create table if not exists public.categorias (
  id                uuid primary key default gen_random_uuid(),
  nombre            text not null,
  tipo              text not null check (tipo in ('INGRESO', 'EGRESO')),
  activa            boolean not null default true,
  orden             integer not null default 100,
  created_at        timestamptz not null default now(),
  creado_por        uuid,
  creado_por_email  text,
  updated_at        timestamptz,
  editado_por       uuid,
  editado_por_email text,
  constraint categorias_nombre_valido
    check (nombre = btrim(nombre) and char_length(nombre) between 2 and 40 and nombre !~ '\s{2,}')
);

-- Sin duplicados por tipo, sin importar mayúsculas ("GNC" = "gnc").
create unique index if not exists categorias_tipo_nombre_uq on public.categorias (tipo, lower(nombre));

drop trigger if exists trg_categorias_autoria on public.categorias;
create trigger trg_categorias_autoria
  before insert or update on public.categorias
  for each row execute function public.fn_sellar_autoria();

-- Categorías base (las mismas que traía la app)
insert into public.categorias (nombre, tipo, orden) values
  ('Viajes', 'INGRESO', 10), ('Alquiler', 'INGRESO', 20), ('Hospedaje', 'INGRESO', 30),
  ('Servicios', 'INGRESO', 40), ('Ventas', 'INGRESO', 50), ('Otros ingresos', 'INGRESO', 90),
  ('Combustible', 'EGRESO', 10), ('Mantenimiento', 'EGRESO', 20), ('Seguro', 'EGRESO', 30),
  ('VTV', 'EGRESO', 40), ('Patente / Impuestos', 'EGRESO', 50), ('Impuestos generales', 'EGRESO', 55),
  ('Honorarios contables', 'EGRESO', 60), ('Sueldos', 'EGRESO', 70), ('Insumos', 'EGRESO', 75),
  ('Servicios', 'EGRESO', 80), ('Comisiones', 'EGRESO', 85), ('Otros egresos', 'EGRESO', 90),
  ('Retiro de socio', 'EGRESO', 95)
on conflict (tipo, lower(nombre)) do nothing;

-- "Retiro de socio" siempre activa y con su nombre exacto.
update public.categorias
set activa = true
where tipo = 'EGRESO' and nombre = 'Retiro de socio' and not activa;

create or replace function public.fn_proteger_categorias_obligatorias()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.tipo = 'EGRESO' and old.nombre = 'Retiro de socio' and not new.activa then
    raise exception using
      errcode = 'P0001',
      message = '"Retiro de socio" es obligatoria: separa los retiros personales de los gastos del negocio y no se puede archivar.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_categorias_obligatorias on public.categorias;
create trigger trg_proteger_categorias_obligatorias
  before update on public.categorias
  for each row execute function public.fn_proteger_categorias_obligatorias();

-- Un retiro de socio nunca se imputa a un vehículo (no ensucia la rentabilidad por patente).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'movimientos_retiro_sin_vehiculo') then
    alter table public.movimientos
      add constraint movimientos_retiro_sin_vehiculo
      check (not (tipo = 'EGRESO' and categoria = 'Retiro de socio' and vehiculo_id is not null)) not valid;
  end if;
end;
$$;

-- Categorías que ya existan en movimientos históricos quedan registradas (activas).
insert into public.categorias (nombre, tipo)
select distinct on (m.tipo, lower(btrim(m.categoria))) btrim(m.categoria), m.tipo
from public.movimientos m
where char_length(btrim(m.categoria)) between 2 and 40
  and btrim(m.categoria) !~ '\s{2,}'
on conflict (tipo, lower(nombre)) do nothing;

-- Validación en la base: categoría activa del tipo correcto al crear o al cambiarla.
create or replace function public.fn_validar_categoria_movimiento()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.categoria is not distinct from old.categoria
     and new.tipo is not distinct from old.tipo then
    return new; -- histórico intacto: puede tener una categoría hoy archivada
  end if;
  if not exists (
    select 1 from public.categorias c
    where c.tipo = new.tipo and c.nombre = new.categoria and c.activa
  ) then
    raise exception using
      errcode = 'P0001',
      message = format('La categoría "%s" no existe o está archivada para %s. Elegí otra o reactivala en "Gestionar categorías".',
                       new.categoria, case when new.tipo = 'INGRESO' then 'ingresos' else 'egresos' end);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_categoria_movimiento on public.movimientos;
create trigger trg_validar_categoria_movimiento
  before insert or update on public.movimientos
  for each row execute function public.fn_validar_categoria_movimiento();

-- Seguridad: lectura y alta para usuarios; al editar solo se puede archivar/reactivar
-- u ordenar (nombre y tipo son inmutables). Nunca se borran.
alter table public.categorias enable row level security;
revoke all on table public.categorias from anon;
revoke all on table public.categorias from authenticated;
grant select, insert on table public.categorias to authenticated;
grant update (activa, orden) on table public.categorias to authenticated;

drop policy if exists categorias_select_auth on public.categorias;
create policy categorias_select_auth on public.categorias for select to authenticated using (true);
drop policy if exists categorias_insert_auth on public.categorias;
create policy categorias_insert_auth on public.categorias for insert to authenticated with check (true);
drop policy if exists categorias_update_auth on public.categorias;
create policy categorias_update_auth on public.categorias for update to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------
-- 3. Traspasos entre cajas (no afectan ingresos, egresos ni rentabilidad)
-- ---------------------------------------------------------------------
create table if not exists public.traspasos (
  id                uuid primary key default gen_random_uuid(),
  fecha             date not null default current_date,
  unidad            text not null references public.unidades (nombre) on update cascade,
  origen            text not null check (origen in ('EFECTIVO', 'DIGITAL', 'TARJETA')),
  destino           text not null check (destino in ('EFECTIVO', 'DIGITAL', 'TARJETA')),
  monto             numeric(14, 2) not null check (monto > 0),
  descripcion       text check (descripcion is null or char_length(descripcion) <= 280),
  created_at        timestamptz not null default now(),
  creado_por        uuid,
  creado_por_email  text,
  updated_at        timestamptz,
  editado_por       uuid,
  editado_por_email text,
  constraint traspasos_cajas_distintas check (origen <> destino)
);

create index if not exists traspasos_fecha_idx  on public.traspasos (fecha desc);
create index if not exists traspasos_unidad_idx on public.traspasos (unidad);

drop trigger if exists trg_traspasos_autoria on public.traspasos;
create trigger trg_traspasos_autoria
  before insert or update on public.traspasos
  for each row execute function public.fn_sellar_autoria();

-- Las eliminaciones quedan en la auditoría (misma tabla que movimientos).
drop trigger if exists trg_auditar_traspasos on public.traspasos;
create trigger trg_auditar_traspasos
  after update or delete on public.traspasos
  for each row execute function public.fn_auditar_movimientos();

-- Se crean y se eliminan (para corregir, se borra y se vuelve a cargar).
alter table public.traspasos enable row level security;
revoke all on table public.traspasos from anon;
revoke all on table public.traspasos from authenticated;
grant select, insert, delete on table public.traspasos to authenticated;

drop policy if exists traspasos_select_auth on public.traspasos;
create policy traspasos_select_auth on public.traspasos for select to authenticated using (true);
drop policy if exists traspasos_insert_auth on public.traspasos;
create policy traspasos_insert_auth on public.traspasos for insert to authenticated with check (true);
drop policy if exists traspasos_delete_auth on public.traspasos;
create policy traspasos_delete_auth on public.traspasos for delete to authenticated using (true);
