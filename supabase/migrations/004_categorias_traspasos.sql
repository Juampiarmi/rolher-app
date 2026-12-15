-- =====================================================================
-- RolHer App · Migración 004 · Categorías editables y traspasos entre cajas
--   * `categorias`: lista compartida por todo el equipo, por tipo
--     (INGRESO / EGRESO). Se crean y se archivan; nunca se borran ni se
--     renombran, así los movimientos históricos conservan su categoría.
--   * Movimientos nuevos (o editados en tipo/categoría) solo aceptan una
--     categoría activa del tipo correcto. Los históricos no se tocan.
--   * "Retiro de socio": categoría de egreso obligatoria (no se puede
--     archivar) para separar los retiros personales de los gastos del
--     negocio. Nunca lleva patente.
--   * `traspasos`: movimientos internos entre cajas (Efectivo, Digital,
--     Tarjeta). No son ingresos ni egresos: solo mueven saldo entre medios.
-- Si ya corriste una versión anterior de esta migración, correla de nuevo:
-- agrega "Retiro de socio" y sus reglas sin tocar nada existente.
-- Requiere la migración 003. Ejecutar en: Supabase → SQL Editor → Run.
-- Es idempotente.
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
