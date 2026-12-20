-- =====================================================================
-- RolHer App · Migración 005 · Módulo interno privado del Hotel (GEA Suites)
--   * `hotel_accesos`: lista de emails con rol `hotel_admin`. Solo ellos ven
--     el módulo /hotel-interno y pueden leer o escribir sus tablas.
--   * `hotel_movimientos_internos`: caja interna del hotel (reemplaza la planilla
--     de Excel: cierres por turno de recepción + egresos). Es PRIVADA: no suma
--     en RolHer hasta que se declara con "Declarar en RolHer".
--   * `hotel_mucamas` y `hotel_turnos_mucamas`: planilla semanal de turnos.
--   * `hotel_declarar_movimiento()`: copia un movimiento interno a la tabla
--     oficial `movimientos` (unidad HOTEL), guarda la referencia y lo marca
--     como declarado, todo en una transacción (sin duplicados).
-- Requiere la migración 004. Ejecutar en: Supabase → SQL Editor → Run.
-- Es idempotente: se puede correr las veces que haga falta.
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
