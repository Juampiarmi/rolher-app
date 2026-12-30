-- =====================================================================
-- RolHer App · Migración 011 · Categorías de compra y venta de autos
--   * INGRESO: "Venta de autos".
--   * EGRESO:  "Compra de autos".
--   * Aditiva: no modifica ni borra categorías ni movimientos existentes.
--     Si alguna ya existe (con cualquier mayúscula), no se toca (ni se reactiva).
--   * No afecta al módulo interno del hotel (GEA Suites).
-- Ejecutar en: Supabase → SQL Editor → Run. Es idempotente.
-- =====================================================================

insert into public.categorias (nombre, tipo, orden) values
  ('Venta de autos', 'INGRESO', 55),
  ('Compra de autos', 'EGRESO', 67)
on conflict (tipo, lower(nombre)) do nothing;
