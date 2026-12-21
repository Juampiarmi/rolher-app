-- =====================================================================
-- RolHer App · Migración 007 · Categoría "Reintegro GNC" (ingreso, UBER)
--   * Agrega "Reintegro GNC" a las categorías de INGRESO, junto a "Viajes".
--   * Aditiva: no modifica ni borra categorías ni movimientos existentes.
--     Si ya existe (con cualquier mayúscula), no se toca.
-- Ejecutar en: Supabase → SQL Editor → Run. Es idempotente.
-- =====================================================================

insert into public.categorias (nombre, tipo, orden)
values ('Reintegro GNC', 'INGRESO', 15)
on conflict (tipo, lower(nombre)) do nothing;
