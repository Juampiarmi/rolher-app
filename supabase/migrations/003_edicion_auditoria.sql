-- =====================================================================
-- RolHer App · Migración 003 · Edición y eliminación con trazabilidad
--   * movimientos: creado_por / editado_por (uuid + email) y updated_at,
--     completados por la base desde la sesión (no se pueden falsear desde la app)
--   * Integridad de cuotas al editar: el plan se regenera si cambian monto,
--     cuotas, fecha, medio de pago o tipo; si ya hay cuotas cobradas, esos
--     cambios se bloquean (las cuotas quedan intactas y sin huérfanas).
--     Al eliminar, las cuotas se borran en cascada (FK existente).
--   * Tabla `auditoria`: registro inmutable de cada edición y eliminación
--     (datos antes / después, usuario y fecha).
-- Ejecutar en: Supabase → SQL Editor → New query → Run. Es idempotente.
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
