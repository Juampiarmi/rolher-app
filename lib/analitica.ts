/** Analítica ejecutiva del Dashboard: períodos con comparación, participación, top de egresos y reservas. Pura. */
import { enFiltroUnidad } from './sedes';
import { esRetiro, type Movimiento } from './types';
import { hoyISO, parseISODate, sumarDias, toISODate } from './format';

const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Períodos del Dashboard (con período de comparación equivalente)
// ---------------------------------------------------------------------------

export const PERIODOS_DASH = ['MES', 'MES_ANTERIOR', 'DIAS_90', 'TODO'] as const;
export type PeriodoDash = (typeof PERIODOS_DASH)[number];

export const PERIODO_DASH_LABEL: Record<PeriodoDash, string> = {
  MES: 'Este mes',
  MES_ANTERIOR: 'Mes anterior',
  DIAS_90: 'Últimos 90 días',
  TODO: 'Todo',
};

export interface RangoDash {
  desde: string | null;
  hasta: string | null;
  /** Período contra el que se calcula la tendencia (null = sin comparación). */
  prevDesde: string | null;
  prevHasta: string | null;
  /** Texto corto de la comparación ("vs. mismo corte del mes anterior"). */
  comparacion: string | null;
}

/**
 * "Este mes" se compara contra el MISMO CORTE del mes anterior (del 1 al mismo día),
 * para no comparar un mes a medias contra uno completo.
 */
export function rangoDashboard(p: PeriodoDash, hoy = hoyISO()): RangoDash {
  const d = parseISODate(hoy) ?? new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  switch (p) {
    case 'MES': {
      const ultimoDiaPrev = new Date(y, m, 0).getDate();
      return {
        desde: toISODate(new Date(y, m, 1)),
        hasta: hoy,
        prevDesde: toISODate(new Date(y, m - 1, 1)),
        prevHasta: toISODate(new Date(y, m - 1, Math.min(d.getDate(), ultimoDiaPrev))),
        comparacion: 'vs. mismo corte del mes anterior',
      };
    }
    case 'MES_ANTERIOR':
      return {
        desde: toISODate(new Date(y, m - 1, 1)),
        hasta: toISODate(new Date(y, m, 0)),
        prevDesde: toISODate(new Date(y, m - 2, 1)),
        prevHasta: toISODate(new Date(y, m - 1, 0)),
        comparacion: 'vs. el mes previo',
      };
    case 'DIAS_90':
      return {
        desde: sumarDias(hoy, -89),
        hasta: hoy,
        prevDesde: sumarDias(hoy, -179),
        prevHasta: sumarDias(hoy, -90),
        comparacion: 'vs. los 90 días previos',
      };
    case 'TODO':
    default:
      return { desde: null, hasta: null, prevDesde: null, prevHasta: null, comparacion: null };
  }
}

const enRango = (f: string, desde: string | null, hasta: string | null) =>
  (!desde || f >= desde) && (!hasta || f <= hasta);

export interface Resumen {
  ingresos: number;
  /** Egresos operativos (sin retiros de socios). */
  egresos: number;
  /** Retiros de socios: salen de la caja pero no son gasto del negocio. */
  retiros: number;
  /** Ingresos − egresos operativos. */
  resultado: number;
  margen: number | null;
}

export function resumen(movs: Movimiento[], unidad: string | null, desde: string | null, hasta: string | null): Resumen {
  let ingresos = 0;
  let egresos = 0;
  let retiros = 0;
  for (const m of movs) {
    if (!enFiltroUnidad(m, unidad)) continue;
    if (!enRango(m.fecha, desde, hasta)) continue;
    if (m.tipo === 'INGRESO') ingresos += m.monto;
    else if (esRetiro(m)) retiros += m.monto;
    else egresos += m.monto;
  }
  const resultado = ingresos - egresos;
  return {
    ingresos: r2(ingresos),
    egresos: r2(egresos),
    retiros: r2(retiros),
    resultado: r2(resultado),
    margen: ingresos > 0 ? resultado / ingresos : null,
  };
}

/**
 * Días calendario del período (inclusive). Sin `desde` (período "Todo"), arranca en el
 * movimiento más antiguo. Nunca menos de 1.
 */
export function diasPeriodo(desde: string | null, hasta: string | null, movs: Movimiento[], hoy = hoyISO()): number {
  let inicio = desde;
  if (!inicio) for (const m of movs) if (!inicio || m.fecha < inicio) inicio = m.fecha;
  const a = parseISODate(inicio ?? hoy);
  const b = parseISODate(hasta ?? hoy);
  if (!a || !b) return 1;
  // Redondeo para absorber cambios de horario de verano.
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1);
}

/** Variación relativa. null si no hay base de comparación (anterior = 0). */
export function variacion(actual: number, anterior: number): number | null {
  if (!Number.isFinite(actual) || !Number.isFinite(anterior) || anterior === 0) return null;
  return (actual - anterior) / Math.abs(anterior);
}

// ---------------------------------------------------------------------------
// Participación por unidad
// ---------------------------------------------------------------------------

export interface ParticipacionUnidad {
  unidad: string;
  ingresos: number;
  egresos: number;
  neto: number;
  /** Porción de los ingresos totales del período (0..1). */
  pctIngresos: number;
}

/** Unidades operativas que siempre se listan, aunque no tengan movimientos en el período. */
export const UNIDADES_OPERATIVAS: readonly string[] = ['UBER', 'TRY', 'HOTEL'];

/**
 * Siempre sobre TODAS las unidades (es una comparación entre ellas). Orden: según `orden`, luego el resto.
 * Las de `siempre` aparecen aunque estén en cero; las demás, solo si tuvieron actividad.
 */
export function participacionPorUnidad(
  movs: Movimiento[],
  desde: string | null,
  hasta: string | null,
  orden: readonly string[],
  siempre: readonly string[] = UNIDADES_OPERATIVAS,
): ParticipacionUnidad[] {
  const acc = new Map<string, { ingresos: number; egresos: number }>();
  for (const u of [...orden, ...siempre]) if (!acc.has(u)) acc.set(u, { ingresos: 0, egresos: 0 });
  for (const m of movs) {
    if (!enRango(m.fecha, desde, hasta) || esRetiro(m)) continue;
    const a = acc.get(m.unidad) ?? { ingresos: 0, egresos: 0 };
    if (m.tipo === 'INGRESO') a.ingresos += m.monto;
    else a.egresos += m.monto;
    acc.set(m.unidad, a);
  }
  const total = [...acc.values()].reduce((s, a) => s + a.ingresos, 0);
  return [...acc.entries()]
    .filter(([u, a]) => siempre.includes(u) || a.ingresos > 0 || a.egresos > 0)
    .map(([unidad, a]) => ({
      unidad,
      ingresos: r2(a.ingresos),
      egresos: r2(a.egresos),
      neto: r2(a.ingresos - a.egresos),
      pctIngresos: total > 0 ? a.ingresos / total : 0,
    }));
}

// ---------------------------------------------------------------------------
// Top categorías de egresos
// ---------------------------------------------------------------------------

export interface CategoriaGasto {
  categoria: string;
  monto: number;
  /** Porción del egreso total del período (0..1). */
  pct: number;
}

export function topCategoriasEgresos(
  movs: Movimiento[],
  unidad: string | null,
  desde: string | null,
  hasta: string | null,
  n = 5,
): { top: CategoriaGasto[]; total: number; resto: number } {
  const acc = new Map<string, number>();
  let total = 0;
  for (const m of movs) {
    // Solo gastos operativos: los retiros de socios se informan aparte.
    if (m.tipo !== 'EGRESO' || esRetiro(m)) continue;
    if (!enFiltroUnidad(m, unidad)) continue;
    if (!enRango(m.fecha, desde, hasta)) continue;
    acc.set(m.categoria, (acc.get(m.categoria) ?? 0) + m.monto);
    total += m.monto;
  }
  const orden = [...acc.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  const top = orden.slice(0, n).map(([categoria, monto]) => ({ categoria, monto: r2(monto), pct: total > 0 ? monto / total : 0 }));
  const sumaTop = top.reduce((s, c) => s + c.monto, 0);
  return { top, total: r2(total), resto: r2(total - sumaTop) };
}

// ---------------------------------------------------------------------------
// Reservas y distribución de utilidades
// ---------------------------------------------------------------------------

export interface ReglaReservas {
  /** % Fondo de mantenimiento / flota */
  fondo: number;
  /** % Reserva de impuestos / estructura */
  impuestos: number;
}

export const REGLA_POR_DEFECTO: ReglaReservas = { fondo: 20, impuestos: 10 };

/** Enteros 0..100 y suma de reservas ≤ 100 (la utilidad distribuible es el resto). */
export function normalizarRegla(r: Partial<ReglaReservas> | null | undefined): ReglaReservas {
  const ent = (v: unknown, def: number) => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : def;
  };
  const fondo = ent(r?.fondo, REGLA_POR_DEFECTO.fondo);
  const impuestos = Math.min(ent(r?.impuestos, REGLA_POR_DEFECTO.impuestos), 100 - fondo);
  return { fondo, impuestos };
}

export interface Distribucion {
  base: number;
  fondo: number;
  impuestos: number;
  utilidad: number;
  pctUtilidad: number;
}

/** Reparte el resultado neto positivo. La utilidad absorbe el redondeo: las tres partes suman exacto. */
export function distribuir(resultadoNeto: number, regla: ReglaReservas): Distribucion {
  const r = normalizarRegla(regla);
  const base = resultadoNeto > 0 ? r2(resultadoNeto) : 0;
  const fondo = r2((base * r.fondo) / 100);
  const impuestos = r2((base * r.impuestos) / 100);
  return { base, fondo, impuestos, utilidad: r2(base - fondo - impuestos), pctUtilidad: 100 - r.fondo - r.impuestos };
}
