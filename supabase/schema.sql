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

-- =====================================================================
-- 11. Módulo interno privado del Hotel · GEA Suites (= migración 005)
-- =====================================================================
-- ---------------------------------------------------------------------
-- 1. Accesos (rol hotel_admin por email)
-- ---------------------------------------------------------------------
create table if not exists public.hotel_accesos (
  email      text primary key,
  rol        text not null default 'hotel_admin' check (rol in ('hotel_admin')),
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint hotel_accesos_email_valido check (email = lower(btrim(email)) and email like '%_@_%')
);

-- >>> CONFIGURAR AQUÍ quién tiene acceso (emails de usuarios ya creados en Supabase Auth) <<<
-- Para quitar un acceso:  update public.hotel_accesos set activo = false where email = '...';
do $$
declare
  v_emails text[] := array[
    -- 'encargada@ejemplo.com'
  ]::text[];
  v text;
begin
  foreach v in array v_emails loop
    insert into public.hotel_accesos (email) values (lower(btrim(v)))
    on conflict (email) do update set activo = true;
  end loop;
end;
$$;

-- La tabla de accesos no se expone a la app: se administra desde el SQL Editor.
alter table public.hotel_accesos enable row level security;
revoke all on table public.hotel_accesos from anon;
revoke all on table public.hotel_accesos from authenticated;

-- ¿El usuario de la sesión es hotel_admin? (el email sale del JWT firmado por Supabase)
create or replace function public.es_hotel_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.hotel_accesos a
    where a.activo
      and a.rol = 'hotel_admin'
      and a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.es_hotel_admin() from public;
revoke all on function public.es_hotel_admin() from anon;
grant execute on function public.es_hotel_admin() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Caja interna del hotel
-- ---------------------------------------------------------------------
create table if not exists public.hotel_movimientos_internos (
  id                   uuid primary key default gen_random_uuid(),
  fecha                date not null default current_date,
  tipo                 text not null check (tipo in ('INGRESO', 'EGRESO')),
  categoria            text not null,
  descripcion          text check (descripcion is null or char_length(descripcion) <= 280),
  monto                numeric(14, 2) not null check (monto > 0 and monto <= 999999999999.99),
  medio_pago           text not null default 'EFECTIVO'
                         check (medio_pago in ('EFECTIVO', 'TRANSFERENCIA', 'MERCADO_PAGO', 'TARJETA')),
  -- Cierre de caja de recepción (como la planilla: turno, recepcionista y cantidad de turnos).
  turno_recepcion      text check (turno_recepcion in ('MANANA', 'TARDE', 'NOCHE')),
  recepcionista        text check (recepcionista is null or (recepcionista = btrim(recepcionista) and char_length(recepcionista) between 1 and 40)),
  cantidad_turnos      integer check (cantidad_turnos is null or cantidad_turnos between 0 and 10000),
  -- Puente con RolHer: si se borra el movimiento oficial, vuelve a quedar Privado.
  rolher_movimiento_id uuid unique references public.movimientos (id) on delete set null,
  estado               text generated always as
                         (case when rolher_movimiento_id is null then 'PRIVADO' else 'DECLARADO' end) stored,
  monto_declarado      numeric(14, 2),
  declarado_at         timestamptz,
  declarado_por_email  text,
  created_at           timestamptz not null default now(),
  creado_por           uuid,
  creado_por_email     text,
  updated_at           timestamptz,
  editado_por          uuid,
  editado_por_email    text,
  constraint hotel_movs_categoria_valida
    check (categoria = btrim(categoria) and char_length(categoria) between 2 and 40),
  constraint hotel_movs_cierre_solo_ingresos
    check (tipo = 'INGRESO' or (turno_recepcion is null and recepcionista is null and cantidad_turnos is null))
);

create index if not exists hotel_movs_fecha_idx on public.hotel_movimientos_internos (fecha desc);

-- Autoría: al crear, y al editar datos (no cuando solo cambia el vínculo con RolHer).
drop trigger if exists trg_hotel_movs_autoria on public.hotel_movimientos_internos;
drop trigger if exists trg_hotel_movs_autoria_ins on public.hotel_movimientos_internos;
create trigger trg_hotel_movs_autoria_ins
  before insert on public.hotel_movimientos_internos
  for each row execute function public.fn_sellar_autoria();
drop trigger if exists trg_hotel_movs_autoria_upd on public.hotel_movimientos_internos;
create trigger trg_hotel_movs_autoria_upd
  before update on public.hotel_movimientos_internos
  for each row
  when (old.rolher_movimiento_id is not distinct from new.rolher_movimiento_id)
  execute function public.fn_sellar_autoria();

-- Un movimiento ya declarado no se edita ni se borra (quedaría distinto del oficial).
create or replace function public.fn_hotel_proteger_declarados()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.rolher_movimiento_id is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception using errcode = 'P0001',
      message = 'Este movimiento ya está declarado en RolHer: no se puede eliminar. Si hace falta, eliminá primero el movimiento oficial en RolHer.';
  end if;
  if (new.fecha, new.tipo, new.categoria, new.descripcion, new.monto, new.medio_pago,
      new.turno_recepcion, new.recepcionista, new.cantidad_turnos)
     is distinct from (old.fecha, old.tipo, old.categoria, old.descripcion, old.monto, old.medio_pago,
      old.turno_recepcion, old.recepcionista, old.cantidad_turnos) then
    raise exception using errcode = 'P0001',
      message = 'Este movimiento ya está declarado en RolHer: no se puede editar.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_hotel_proteger_declarados on public.hotel_movimientos_internos;
create trigger trg_hotel_proteger_declarados
  before update or delete on public.hotel_movimientos_internos
  for each row execute function public.fn_hotel_proteger_declarados();

-- ---------------------------------------------------------------------
-- 3. Mucamas y turnos
-- ---------------------------------------------------------------------
create table if not exists public.hotel_mucamas (
  id                uuid primary key default gen_random_uuid(),
  nombre            text not null,
  activa            boolean not null default true,
  orden             integer not null default 100,
  -- Turno habitual de lunes (posición 1) a domingo (posición 7).
  semana_habitual   text[] not null default array['LIBRE','LIBRE','LIBRE','LIBRE','LIBRE','LIBRE','LIBRE'],
  created_at        timestamptz not null default now(),
  creado_por        uuid,
  creado_por_email  text,
  updated_at        timestamptz,
  editado_por       uuid,
  editado_por_email text,
  constraint hotel_mucamas_nombre_valido
    check (nombre = btrim(nombre) and char_length(nombre) between 2 and 40 and nombre !~ '\s{2,}'),
  constraint hotel_mucamas_semana_valida
    check (cardinality(semana_habitual) = 7
           and semana_habitual <@ array['LIBRE','MANANA','TARDE','DOBLE','FRANCO'])
);

create unique index if not exists hotel_mucamas_nombre_uq on public.hotel_mucamas (lower(nombre));

drop trigger if exists trg_hotel_mucamas_autoria on public.hotel_mucamas;
create trigger trg_hotel_mucamas_autoria
  before insert or update on public.hotel_mucamas
  for each row execute function public.fn_sellar_autoria();

-- Un casillero vacío ("Libre") es la ausencia de fila.
create table if not exists public.hotel_turnos_mucamas (
  id                uuid primary key default gen_random_uuid(),
  mucama_id         uuid not null references public.hotel_mucamas (id) on delete cascade,
  fecha             date not null,
  turno             text not null check (turno in ('MANANA', 'TARDE', 'DOBLE', 'FRANCO')),
  created_at        timestamptz not null default now(),
  creado_por        uuid,
  creado_por_email  text,
  updated_at        timestamptz,
  editado_por       uuid,
  editado_por_email text,
  constraint hotel_turnos_unico unique (mucama_id, fecha)
);

create index if not exists hotel_turnos_fecha_idx on public.hotel_turnos_mucamas (fecha);

drop trigger if exists trg_hotel_turnos_autoria on public.hotel_turnos_mucamas;
create trigger trg_hotel_turnos_autoria
  before insert or update on public.hotel_turnos_mucamas
  for each row execute function public.fn_sellar_autoria();

-- ---------------------------------------------------------------------
-- 4. Seguridad: solo hotel_admin lee o escribe (RLS + permisos por columna)
-- ---------------------------------------------------------------------
alter table public.hotel_movimientos_internos enable row level security;
alter table public.hotel_mucamas              enable row level security;
alter table public.hotel_turnos_mucamas       enable row level security;

revoke all on table public.hotel_movimientos_internos from anon;
revoke all on table public.hotel_movimientos_internos from authenticated;
revoke all on table public.hotel_mucamas              from anon;
revoke all on table public.hotel_mucamas              from authenticated;
revoke all on table public.hotel_turnos_mucamas       from anon;
revoke all on table public.hotel_turnos_mucamas       from authenticated;

-- El vínculo con RolHer (rolher_movimiento_id, monto/fecha/autor de la declaración)
-- solo lo escribe hotel_declarar_movimiento(): la app no puede tocarlo directo.
grant select, delete on table public.hotel_movimientos_internos to authenticated;
grant insert (fecha, tipo, categoria, descripcion, monto, medio_pago, turno_recepcion, recepcionista, cantidad_turnos)
  on table public.hotel_movimientos_internos to authenticated;
grant update (fecha, tipo, categoria, descripcion, monto, medio_pago, turno_recepcion, recepcionista, cantidad_turnos)
  on table public.hotel_movimientos_internos to authenticated;

grant select on table public.hotel_mucamas to authenticated;
grant insert (nombre, activa, orden, semana_habitual) on table public.hotel_mucamas to authenticated;
grant update (nombre, activa, orden, semana_habitual) on table public.hotel_mucamas to authenticated;

grant select, delete on table public.hotel_turnos_mucamas to authenticated;
grant insert (mucama_id, fecha, turno) on table public.hotel_turnos_mucamas to authenticated;
grant update (mucama_id, fecha, turno) on table public.hotel_turnos_mucamas to authenticated;

drop policy if exists hotel_movs_admin on public.hotel_movimientos_internos;
create policy hotel_movs_admin on public.hotel_movimientos_internos
  for all to authenticated using (public.es_hotel_admin()) with check (public.es_hotel_admin());

drop policy if exists hotel_mucamas_admin on public.hotel_mucamas;
create policy hotel_mucamas_admin on public.hotel_mucamas
  for all to authenticated using (public.es_hotel_admin()) with check (public.es_hotel_admin());

drop policy if exists hotel_turnos_admin on public.hotel_turnos_mucamas;
create policy hotel_turnos_admin on public.hotel_turnos_mucamas
  for all to authenticated using (public.es_hotel_admin()) with check (public.es_hotel_admin());

-- ---------------------------------------------------------------------
-- 5. Puente "Declarar en RolHer" (1 clic, atómico, sin duplicados)
-- ---------------------------------------------------------------------
create or replace function public.hotel_declarar_movimiento(
  p_id          uuid,
  p_categoria   text default null,
  p_monto       numeric default null,
  p_descripcion text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r       public.hotel_movimientos_internos%rowtype;
  v_monto numeric(14, 2);
  v_cat   text;
  v_desc  text;
  v_id    uuid;
begin
  if not public.es_hotel_admin() then
    raise exception using errcode = 'P0001', message = 'No tenés acceso al módulo interno del hotel.';
  end if;

  -- Bloquea la fila: dos toques simultáneos no pueden declarar dos veces.
  select * into r from public.hotel_movimientos_internos where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'El movimiento interno ya no existe.';
  end if;
  if r.rolher_movimiento_id is not null then
    raise exception using errcode = 'P0001', message = 'Este movimiento ya fue declarado en RolHer.';
  end if;

  v_monto := coalesce(p_monto, r.monto);
  if v_monto is null or v_monto <= 0 or v_monto > 999999999999.99 then
    raise exception using errcode = 'P0001', message = 'El monto a declarar debe ser mayor a 0.';
  end if;
  v_cat  := coalesce(nullif(btrim(p_categoria), ''), r.categoria);
  v_desc := nullif(btrim(coalesce(p_descripcion, r.descripcion, '')), '');
  if v_desc is not null and char_length(v_desc) > 280 then
    raise exception using errcode = 'P0001', message = 'La descripción no puede superar 280 caracteres.';
  end if;

  -- Cierre de recepción sin descripción: se arma una ("Turno tarde · recepcionista · 30 turnos").
  if p_descripcion is null and v_desc is null and r.turno_recepcion is not null then
    v_desc := concat_ws(' · ',
      'Turno ' || case r.turno_recepcion when 'MANANA' then 'mañana' when 'TARDE' then 'tarde' else 'noche' end,
      r.recepcionista,
      case when coalesce(r.cantidad_turnos, 0) > 0 then r.cantidad_turnos || ' turnos' end);
  end if;

  -- Pasa por todas las reglas oficiales (categoría activa, autoría, auditoría).
  insert into public.movimientos (fecha, unidad, tipo, categoria, monto, medio_pago, cuotas, descripcion)
  values (r.fecha, 'HOTEL', r.tipo, v_cat, v_monto, r.medio_pago, 1, v_desc)
  returning id into v_id;

  update public.hotel_movimientos_internos
  set rolher_movimiento_id = v_id,
      monto_declarado      = v_monto,
      declarado_at         = now(),
      declarado_por_email  = nullif(auth.jwt() ->> 'email', '')
  where id = p_id;

  return v_id;
end;
$$;

revoke all on function public.hotel_declarar_movimiento(uuid, text, numeric, text) from public;
revoke all on function public.hotel_declarar_movimiento(uuid, text, numeric, text) from anon;
grant execute on function public.hotel_declarar_movimiento(uuid, text, numeric, text) to authenticated;

-- =====================================================================
-- 12. Turnos de mucamas: refuerzos, ausencias y generador (= migración 006)
-- =====================================================================
-- ---------------------------------------------------------------------
-- 1. Turnos del cuadro operativo
-- ---------------------------------------------------------------------
alter table public.hotel_turnos_mucamas drop constraint if exists hotel_turnos_mucamas_turno_check;
alter table public.hotel_turnos_mucamas drop constraint if exists hotel_turnos_turno_valido;
alter table public.hotel_turnos_mucamas add constraint hotel_turnos_turno_valido
  check (turno in ('MANANA', 'TARDE', 'TARDE_NOCHE', 'NOCHE', 'DOBLE', 'FRANCO'));

alter table public.hotel_mucamas drop constraint if exists hotel_mucamas_semana_valida;
alter table public.hotel_mucamas add constraint hotel_mucamas_semana_valida
  check (cardinality(semana_habitual) = 7
         and semana_habitual <@ array['LIBRE', 'MANANA', 'TARDE', 'TARDE_NOCHE', 'NOCHE', 'DOBLE', 'FRANCO']);

-- ---------------------------------------------------------------------
-- 2. Plantel fijo / refuerzos
-- ---------------------------------------------------------------------
alter table public.hotel_mucamas add column if not exists plantel text not null default 'FIJO';
alter table public.hotel_mucamas drop constraint if exists hotel_mucamas_plantel_valido;
alter table public.hotel_mucamas add constraint hotel_mucamas_plantel_valido check (plantel in ('FIJO', 'REFUERZO'));

-- ---------------------------------------------------------------------
-- 3. Refuerzo, ausencias y reemplazos en cada turno
-- ---------------------------------------------------------------------
alter table public.hotel_turnos_mucamas add column if not exists refuerzo boolean not null default false;
alter table public.hotel_turnos_mucamas add column if not exists estado text not null default 'ASIGNADO';
alter table public.hotel_turnos_mucamas add column if not exists reemplaza_a uuid
  references public.hotel_mucamas (id) on delete set null;

alter table public.hotel_turnos_mucamas drop constraint if exists hotel_turnos_estado_valido;
alter table public.hotel_turnos_mucamas add constraint hotel_turnos_estado_valido
  check (estado in ('ASIGNADO', 'AUSENTE', 'SUSPENDIDA'));
-- Un franco es solo un franco: no es refuerzo, no tiene ausencia ni reemplaza a nadie.
alter table public.hotel_turnos_mucamas drop constraint if exists hotel_turnos_franco_simple;
alter table public.hotel_turnos_mucamas add constraint hotel_turnos_franco_simple
  check (turno <> 'FRANCO' or (estado = 'ASIGNADO' and not refuerzo and reemplaza_a is null));
alter table public.hotel_turnos_mucamas drop constraint if exists hotel_turnos_reemplazo_distinto;
alter table public.hotel_turnos_mucamas add constraint hotel_turnos_reemplazo_distinto
  check (reemplaza_a is null or reemplaza_a <> mucama_id);

-- ---------------------------------------------------------------------
-- 4. Días con refuerzo
-- ---------------------------------------------------------------------
create table if not exists public.hotel_refuerzos (
  fecha             date primary key,
  turno             text not null default 'NOCHE' check (turno in ('MANANA', 'TARDE', 'TARDE_NOCHE', 'NOCHE')),
  cupos             smallint not null default 1 check (cupos between 1 and 5),
  created_at        timestamptz not null default now(),
  creado_por        uuid,
  creado_por_email  text,
  updated_at        timestamptz,
  editado_por       uuid,
  editado_por_email text
);

drop trigger if exists trg_hotel_refuerzos_autoria on public.hotel_refuerzos;
create trigger trg_hotel_refuerzos_autoria
  before insert or update on public.hotel_refuerzos
  for each row execute function public.fn_sellar_autoria();

-- ---------------------------------------------------------------------
-- 5. Seguridad: solo hotel_admin (RLS + permisos por columna)
-- ---------------------------------------------------------------------
alter table public.hotel_refuerzos enable row level security;
revoke all on table public.hotel_refuerzos from anon;
revoke all on table public.hotel_refuerzos from authenticated;
grant select, delete on table public.hotel_refuerzos to authenticated;
grant insert (fecha, turno, cupos) on table public.hotel_refuerzos to authenticated;
grant update (fecha, turno, cupos) on table public.hotel_refuerzos to authenticated;

drop policy if exists hotel_refuerzos_admin on public.hotel_refuerzos;
create policy hotel_refuerzos_admin on public.hotel_refuerzos
  for all to authenticated using (public.es_hotel_admin()) with check (public.es_hotel_admin());

grant insert (plantel) on table public.hotel_mucamas to authenticated;
grant update (plantel) on table public.hotel_mucamas to authenticated;
grant insert (refuerzo, estado, reemplaza_a) on table public.hotel_turnos_mucamas to authenticated;
grant update (refuerzo, estado, reemplaza_a) on table public.hotel_turnos_mucamas to authenticated;

-- ---------------------------------------------------------------------
-- 6. Reemplazo rápido: marca la ausencia y asigna el mismo turno a otra mucama
--    (todo junto o nada). Corre con los permisos de quien la llama.
-- ---------------------------------------------------------------------
create or replace function public.hotel_reemplazar_turno(
  p_mucama_id    uuid,
  p_fecha        date,
  p_reemplazo_id uuid,
  p_motivo       text default 'AUSENTE'
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  r      public.hotel_turnos_mucamas%rowtype;
  v_otro public.hotel_turnos_mucamas%rowtype;
  v_m    public.hotel_mucamas%rowtype;
begin
  if not public.es_hotel_admin() then
    raise exception using errcode = 'P0001', message = 'No tenés acceso al módulo interno del hotel.';
  end if;
  if p_motivo is null or p_motivo not in ('AUSENTE', 'SUSPENDIDA') then
    raise exception using errcode = 'P0001', message = 'El motivo tiene que ser Ausente o Suspendida.';
  end if;
  if p_reemplazo_id is null or p_reemplazo_id = p_mucama_id then
    raise exception using errcode = 'P0001', message = 'Elegí otra mucama para el reemplazo.';
  end if;

  select * into r from public.hotel_turnos_mucamas
  where mucama_id = p_mucama_id and fecha = p_fecha
  for update;
  if not found or r.turno = 'FRANCO' then
    raise exception using errcode = 'P0001', message = 'Ese día no tiene un turno asignado para reemplazar.';
  end if;

  if exists (select 1 from public.hotel_turnos_mucamas where fecha = p_fecha and reemplaza_a = p_mucama_id) then
    raise exception using errcode = 'P0001', message = 'Ese turno ya tiene un reemplazo. Quitá la ausencia para cambiarlo.';
  end if;

  select * into v_m from public.hotel_mucamas where id = p_reemplazo_id;
  if not found or not v_m.activa then
    raise exception using errcode = 'P0001', message = 'La mucama elegida no está activa.';
  end if;

  select * into v_otro from public.hotel_turnos_mucamas
  where mucama_id = p_reemplazo_id and fecha = p_fecha
  for update;
  if found and v_otro.turno <> 'FRANCO' then
    raise exception using errcode = 'P0001', message = format('%s ya tiene turno ese día.', v_m.nombre);
  end if;

  update public.hotel_turnos_mucamas
  set estado = p_motivo
  where mucama_id = p_mucama_id and fecha = p_fecha;

  insert into public.hotel_turnos_mucamas (mucama_id, fecha, turno, refuerzo, estado, reemplaza_a)
  values (p_reemplazo_id, p_fecha, r.turno, r.refuerzo, 'ASIGNADO', p_mucama_id)
  on conflict (mucama_id, fecha) do update
    set turno = excluded.turno,
        refuerzo = excluded.refuerzo,
        estado = 'ASIGNADO',
        reemplaza_a = excluded.reemplaza_a;
end;
$$;

-- Vuelve a dejar el turno como asignado y saca el reemplazo (si lo había).
create or replace function public.hotel_quitar_ausencia(p_mucama_id uuid, p_fecha date)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.es_hotel_admin() then
    raise exception using errcode = 'P0001', message = 'No tenés acceso al módulo interno del hotel.';
  end if;
  update public.hotel_turnos_mucamas
  set estado = 'ASIGNADO'
  where mucama_id = p_mucama_id and fecha = p_fecha and estado <> 'ASIGNADO';
  if not found then
    raise exception using errcode = 'P0001', message = 'Ese turno no tiene una ausencia para quitar.';
  end if;
  delete from public.hotel_turnos_mucamas where fecha = p_fecha and reemplaza_a = p_mucama_id;
end;
$$;

-- Guarda una semana completa (la del generador): reemplaza turnos y refuerzos de
-- lunes a domingo en una sola transacción.
create or replace function public.hotel_guardar_semana(p_lunes date, p_turnos jsonb, p_refuerzos jsonb)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_n integer;
begin
  if not public.es_hotel_admin() then
    raise exception using errcode = 'P0001', message = 'No tenés acceso al módulo interno del hotel.';
  end if;
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception using errcode = 'P0001', message = 'La semana tiene que empezar un lunes.';
  end if;
  if jsonb_typeof(coalesce(p_turnos, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_refuerzos, '[]'::jsonb)) <> 'array' then
    raise exception using errcode = 'P0001', message = 'Formato de semana inválido.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(coalesce(p_turnos, '[]'::jsonb)) as x(fecha date)
    where x.fecha is null or x.fecha not between p_lunes and p_lunes + 6
  ) or exists (
    select 1 from jsonb_to_recordset(coalesce(p_refuerzos, '[]'::jsonb)) as x(fecha date)
    where x.fecha is null or x.fecha not between p_lunes and p_lunes + 6
  ) then
    raise exception using errcode = 'P0001', message = 'Hay turnos fuera de la semana elegida.';
  end if;

  delete from public.hotel_turnos_mucamas where fecha between p_lunes and p_lunes + 6;
  delete from public.hotel_refuerzos where fecha between p_lunes and p_lunes + 6;

  insert into public.hotel_turnos_mucamas (mucama_id, fecha, turno, refuerzo)
  select x.mucama_id, x.fecha, x.turno, coalesce(x.refuerzo, false)
  from jsonb_to_recordset(coalesce(p_turnos, '[]'::jsonb)) as x(mucama_id uuid, fecha date, turno text, refuerzo boolean);
  get diagnostics v_n = row_count;

  insert into public.hotel_refuerzos (fecha, turno, cupos)
  select x.fecha, coalesce(x.turno, 'NOCHE'), coalesce(x.cupos, 1)
  from jsonb_to_recordset(coalesce(p_refuerzos, '[]'::jsonb)) as x(fecha date, turno text, cupos smallint);

  return v_n;
end;
$$;

revoke all on function public.hotel_reemplazar_turno(uuid, date, uuid, text) from public;
revoke all on function public.hotel_reemplazar_turno(uuid, date, uuid, text) from anon;
grant execute on function public.hotel_reemplazar_turno(uuid, date, uuid, text) to authenticated;
revoke all on function public.hotel_quitar_ausencia(uuid, date) from public;
revoke all on function public.hotel_quitar_ausencia(uuid, date) from anon;
grant execute on function public.hotel_quitar_ausencia(uuid, date) to authenticated;
revoke all on function public.hotel_guardar_semana(date, jsonb, jsonb) from public;
revoke all on function public.hotel_guardar_semana(date, jsonb, jsonb) from anon;
grant execute on function public.hotel_guardar_semana(date, jsonb, jsonb) to authenticated;

-- =====================================================================
-- 13. Categoría "Reintegro GNC" (= migración 007)
-- =====================================================================
insert into public.categorias (nombre, tipo, orden)
values ('Reintegro GNC', 'INGRESO', 15)
on conflict (tipo, lower(nombre)) do nothing;

-- Categorías por defecto agregadas en la migración 010 (idempotente, no toca existentes).
insert into public.categorias (nombre, tipo, orden) values
  ('Siniestros', 'INGRESO', 60),
  ('Cuotas planes de ahorro', 'EGRESO', 63),
  ('Alquiler oficina / galpón', 'EGRESO', 65),
  ('Viáticos', 'EGRESO', 77)
on conflict (tipo, lower(nombre)) do nothing;

-- Compra y venta de autos (migración 011; idempotente, no toca existentes).
insert into public.categorias (nombre, tipo, orden) values
  ('Venta de autos', 'INGRESO', 55),
  ('Compra de autos', 'EGRESO', 67)
on conflict (tipo, lower(nombre)) do nothing;

-- =====================================================================
-- 14. Novedades y pendientes de recepción (= migración 008)
-- =====================================================================
create table if not exists public.hotel_novedades (
  id                  uuid primary key default gen_random_uuid(),
  fecha               date not null,
  turno_recepcion     text not null check (turno_recepcion in ('MANANA', 'TARDE', 'NOCHE')),
  recepcionista       text not null default '' check (char_length(recepcionista) <= 40),
  -- Misma clave que usa la app para agrupar el cierre (sin mayúsculas ni espacios de más).
  recepcionista_clave text generated always as (lower(regexp_replace(btrim(recepcionista), '\s+', ' ', 'g'))) stored,
  texto               text not null check (char_length(btrim(texto)) between 1 and 280),
  pendiente           boolean not null default false,
  resuelta_at         timestamptz,
  resuelta_por_email  text,
  created_at          timestamptz not null default now(),
  creado_por          uuid,
  creado_por_email    text,
  updated_at          timestamptz,
  editado_por         uuid,
  editado_por_email   text
);

-- Una novedad por cierre (fecha + turno + recepcionista).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hotel_novedades_cierre_unico') then
    alter table public.hotel_novedades
      add constraint hotel_novedades_cierre_unico unique (fecha, turno_recepcion, recepcionista_clave);
  end if;
end;
$$;

create index if not exists hotel_novedades_pendientes_idx
  on public.hotel_novedades (fecha) where pendiente and resuelta_at is null;

drop trigger if exists trg_hotel_novedades_autoria on public.hotel_novedades;
create trigger trg_hotel_novedades_autoria
  before insert or update on public.hotel_novedades
  for each row execute function public.fn_sellar_autoria();

-- Al marcarla resuelta (o reabrirla) la base sella cuándo y quién.
create or replace function public.fn_hotel_novedad_resuelta()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.resuelta_at is not null and (tg_op = 'INSERT' or old.resuelta_at is null) then
    new.resuelta_at        := now();
    new.resuelta_por_email := nullif(auth.jwt() ->> 'email', '');
  elsif new.resuelta_at is null then
    new.resuelta_por_email := null;
  else
    new.resuelta_at        := old.resuelta_at;
    new.resuelta_por_email := old.resuelta_por_email;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_hotel_novedades_resuelta on public.hotel_novedades;
create trigger trg_hotel_novedades_resuelta
  before insert or update on public.hotel_novedades
  for each row execute function public.fn_hotel_novedad_resuelta();

-- Seguridad: solo hotel_admin (RLS + permisos por columna).
alter table public.hotel_novedades enable row level security;
revoke all on table public.hotel_novedades from anon;
revoke all on table public.hotel_novedades from authenticated;
grant select, delete on table public.hotel_novedades to authenticated;
grant insert (fecha, turno_recepcion, recepcionista, texto, pendiente, resuelta_at) on table public.hotel_novedades to authenticated;
grant update (fecha, turno_recepcion, recepcionista, texto, pendiente, resuelta_at) on table public.hotel_novedades to authenticated;

drop policy if exists hotel_novedades_admin on public.hotel_novedades;
create policy hotel_novedades_admin on public.hotel_novedades
  for all to authenticated using (public.es_hotel_admin()) with check (public.es_hotel_admin());

-- =====================================================================
-- 15. Plaza de UBER: Tucumán / Salta (= migración 009)
--     Columna aditiva con default TUCUMAN: lo histórico queda en Tucumán.
--     Solo UBER puede ser SALTA.
-- =====================================================================
alter table public.movimientos add column if not exists sede text not null default 'TUCUMAN';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'movimientos_sede_valida') then
    alter table public.movimientos
      add constraint movimientos_sede_valida check (sede in ('TUCUMAN', 'SALTA'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'movimientos_sede_solo_uber') then
    alter table public.movimientos
      add constraint movimientos_sede_solo_uber check (sede = 'TUCUMAN' or unidad = 'UBER');
  end if;
end $$;

create index if not exists movimientos_unidad_sede_idx on public.movimientos (unidad, sede);
