/**
 * Plazas de UBER (Tucumán / Salta). Migración 009: `movimientos.sede`, default TUCUMAN.
 *
 * Filtro de unidad compuesto, usado por Dashboard, Movimientos, Cuotas e Informes:
 *   ""             → todas las unidades
 *   "UBER"         → UBER total (las dos plazas)
 *   "UBER:SALTA"   → solo UBER Salta (ídem "UBER:TUCUMAN")
 *   "TRY", "HOTEL" → esa unidad
 * Lo que no trae sede (registros previos a la 009, traspasos) cuenta como Tucumán.
 */
export const SEDES = ['TUCUMAN', 'SALTA'] as const;
export type Sede = (typeof SEDES)[number];

export const SEDE_DEFAULT: Sede = 'TUCUMAN';
export const SEDE_LABEL: Record<Sede, string> = { TUCUMAN: 'Tucumán', SALTA: 'Salta' };

/** Única unidad que se divide por plaza. */
export const UNIDAD_CON_SEDE = 'UBER';

export const tieneSede = (unidad: string) => unidad.trim().toUpperCase() === UNIDAD_CON_SEDE;

export const sedeValida = (v: unknown): Sede => (v === 'SALTA' ? 'SALTA' : 'TUCUMAN');

/** Valor de filtro para una plaza: "UBER:SALTA". */
export const filtroSede = (sede: Sede) => `${UNIDAD_CON_SEDE}:${sede}`;

/** Separa un filtro compuesto en unidad y plaza (null = todas). */
export function partirFiltroUnidad(filtro: string | null | undefined): { unidad: string | null; sede: Sede | null } {
  if (!filtro) return { unidad: null, sede: null };
  const [u = '', s] = filtro.split(':');
  const unidad = u.trim().toUpperCase() || null;
  const sede = unidad === UNIDAD_CON_SEDE && (s === 'TUCUMAN' || s === 'SALTA') ? s : null;
  return { unidad, sede };
}

/** ¿El registro (movimiento, cuota o traspaso) entra en el filtro de unidad? */
export function enFiltroUnidad(x: { unidad: string; sede?: Sede | null }, filtro: string | null | undefined): boolean {
  if (!filtro) return true;
  const { unidad, sede } = partirFiltroUnidad(filtro);
  if (unidad !== null && x.unidad !== unidad) return false;
  return sede === null || (x.sede ?? SEDE_DEFAULT) === sede;
}

/** "UBER Salta", "UBER" (total), "TRY"… para títulos, PDF y nombres. */
export function etiquetaFiltroUnidad(filtro: string | null | undefined): string {
  const { unidad, sede } = partirFiltroUnidad(filtro);
  if (!unidad) return 'Todas';
  return sede ? `${unidad} ${SEDE_LABEL[sede]}` : unidad;
}

/** Unidad de un movimiento con su plaza si es de UBER: "UBER · Salta". */
export function etiquetaUnidadMovimiento(m: { unidad: string; sede?: Sede | null }): string {
  return tieneSede(m.unidad) ? `${m.unidad} · ${SEDE_LABEL[m.sede ?? SEDE_DEFAULT]}` : m.unidad;
}

export interface ResultadoPlaza {
  sede: Sede;
  ingresos: number;
  /** Egresos operativos (sin retiros de socio). */
  egresos: number;
  retiros: number;
  resultado: number;
  cantidad: number;
}

/**
 * Desglose de UBER por plaza en un rango (inclusive; null = sin límite).
 * Mismo criterio que el resto: los retiros de socio no restan al resultado.
 */
export function resultadoPorPlaza(
  movs: readonly { unidad: string; sede?: Sede | null; fecha: string; tipo: 'INGRESO' | 'EGRESO'; categoria: string; monto: number }[],
  desde: string | null,
  hasta: string | null,
  esRetiro: (m: { tipo: 'INGRESO' | 'EGRESO'; categoria: string }) => boolean,
): ResultadoPlaza[] {
  const acc = new Map<Sede, ResultadoPlaza>(SEDES.map((s) => [s, { sede: s, ingresos: 0, egresos: 0, retiros: 0, resultado: 0, cantidad: 0 }]));
  for (const m of movs) {
    if (m.unidad !== UNIDAD_CON_SEDE) continue;
    if (desde && m.fecha < desde) continue;
    if (hasta && m.fecha > hasta) continue;
    const r = acc.get(m.sede ?? SEDE_DEFAULT)!;
    r.cantidad++;
    if (m.tipo === 'INGRESO') r.ingresos += m.monto;
    else if (esRetiro(m)) r.retiros += m.monto;
    else r.egresos += m.monto;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return [...acc.values()].map((r) => ({
    ...r,
    ingresos: r2(r.ingresos),
    egresos: r2(r.egresos),
    retiros: r2(r.retiros),
    resultado: r2(r.ingresos - r.egresos),
  }));
}
