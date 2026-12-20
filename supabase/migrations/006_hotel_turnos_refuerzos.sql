-- =====================================================================
-- RolHer App · Migración 006 · Turnos de mucamas: cuadro operativo,
-- refuerzos, ausencias / reemplazos y generador de semana (GEA Suites)
--   * Turnos del cuadro operativo: Mañana (07 a 15), Tarde (15 a 23),
--     Tarde-noche (17 a 01) y Noche (23 a 07), además de Doble y Franco.
--   * `hotel_mucamas.plantel`: FIJO (plantel estable) o REFUERZO (eventuales).
--   * `hotel_turnos_mucamas`: marca de refuerzo, estado (Asignado / Ausente /
--     Suspendida) y a quién reemplaza.
--   * `hotel_refuerzos`: días que llevan refuerzo (turno y cupos).
--   * Funciones atómicas: reemplazar un turno, quitar una ausencia y guardar
--     una semana generada. Corren con los permisos del usuario (RLS incluida).
-- Requiere la migración 005. Ejecutar en: Supabase → SQL Editor → Run.
-- Es idempotente: se puede correr las veces que haga falta.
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
