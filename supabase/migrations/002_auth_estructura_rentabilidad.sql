-- =====================================================================
-- RolHer App · Migración 002
--   * Login obligatorio: se cierra el acceso anónimo (solo `authenticated`)
--   * Nueva unidad ESTRUCTURA (gastos fijos compartidos)
--   * Reglas de vehículo en movimientos (rentabilidad neta por patente)
--   * search_path fijo en la función del trigger (recomendación de Supabase)
-- Ejecutar en: Supabase → SQL Editor → New query → Run. Es idempotente.
-- =====================================================================

-- 1. Unidad ESTRUCTURA
insert into public.unidades (nombre) values ('ESTRUCTURA')
on conflict (nombre) do nothing;

-- 2. Función del plan de cuotas con search_path fijo (misma lógica)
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

-- ---------------------------------------------------------------------
-- 3. Reglas de negocio agregadas (idempotentes)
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
-- 4. Seguridad: solo usuarios autenticados (Supabase Auth)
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
