-- =====================================================================
-- RolHer App · Migración 008 · Novedades y pendientes de recepción (GEA Suites)
--   * `hotel_novedades`: una nota opcional por cierre de turno (fecha +
--     turno + recepcionista), que puede quedar como pendiente y marcarse
--     resuelta. No modifica ninguna tabla existente ni datos históricos.
--   * Solo la ven y la editan los usuarios con rol hotel_admin (RLS).
-- Requiere las migraciones 004 y 005. Ejecutar en: Supabase → SQL Editor → Run.
-- Es idempotente: se puede correr las veces que haga falta.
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
