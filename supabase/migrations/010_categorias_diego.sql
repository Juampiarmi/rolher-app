-- =====================================================================
-- RolHer App · Migración 010 · Nuevas categorías por defecto
--   * INGRESO: "Siniestros" (indemnizaciones de la compañía de seguros por choques).
--   * EGRESO:  "Cuotas planes de ahorro", "Alquiler oficina / galpón", "Viáticos".
--   * Aditiva: no modifica ni borra categorías ni movimientos existentes.
--     Si alguna ya existe (con cualquier mayúscula), no se toca (ni se reactiva).
--   * No afecta al módulo interno del hotel (GEA Suites).
-- Ejecutar en: Supabase → SQL Editor → Run. Es idempotente.
-- =====================================================================

insert into public.categorias (nombre, tipo, orden) values
  ('Siniestros', 'INGRESO', 60),
  ('Cuotas planes de ahorro', 'EGRESO', 63),
  ('Alquiler oficina / galpón', 'EGRESO', 65),
  ('Viáticos', 'EGRESO', 77)
on conflict (tipo, lower(nombre)) do nothing;
