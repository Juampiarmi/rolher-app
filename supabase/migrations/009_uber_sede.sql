-- =====================================================================
-- RolHer App · Migración 009 · Plaza (sede) de los movimientos de UBER
--   * Agrega `movimientos.sede` ('TUCUMAN' | 'SALTA'), obligatoria con
--     default 'TUCUMAN': todo lo ya cargado queda asignado a Tucumán sin
--     reescribir ni borrar nada (Postgres completa la columna con el default).
--   * Solo UBER puede tener sede SALTA; el resto de las unidades queda siempre
--     en TUCUMAN (regla `movimientos_sede_solo_uber`).
--   * Aditiva: no modifica otras columnas, tablas ni el módulo del hotel.
--     Las apps anteriores siguen funcionando (si no mandan sede, va Tucumán).
-- Ejecutar en: Supabase → SQL Editor → Run. Es idempotente.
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

-- Que PostgREST vea la columna nueva sin esperar.
notify pgrst, 'reload schema';
