/**
 * Identidad de color por unidad, compartida por badges y gráficos.
 * Paleta validada para daltonismo (ΔE CVD ≥ 13 entre UBER/TRY/HOTEL) y lejos del
 * verde azulado (ingresos) y el naranja (egresos). ESTRUCTURA es neutra a propósito:
 * es gasto compartido, no una línea de negocio. El nombre siempre va escrito al lado.
 */
export const COLOR_UNIDAD: Record<string, string> = {
  UBER: '#257de0',
  TRY: '#f2a600',
  HOTEL: '#e24d8b',
  ESTRUCTURA: '#94a3b8',
};

export const COLOR_UNIDAD_OTRA = '#94a3b8';

export const colorUnidad = (u: string) => COLOR_UNIDAD[u] ?? COLOR_UNIDAD_OTRA;

/** Clases de badge (fondo suave + texto oscuro del mismo tono, contraste AA). */
export const BADGE_UNIDAD: Record<string, string> = {
  UBER: 'bg-blue-50 text-blue-800 ring-blue-200',
  TRY: 'bg-amber-50 text-amber-900 ring-amber-200',
  HOTEL: 'bg-pink-50 text-pink-800 ring-pink-200',
  ESTRUCTURA: 'bg-slate-100 text-slate-700 ring-slate-300',
};
