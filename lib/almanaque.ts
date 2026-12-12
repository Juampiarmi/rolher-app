/** Lógica pura del Almanaque de movimientos: grilla mensual (lunes primero) y totales por día. */
import type { Movimiento } from './types';
import { parseISODate, toISODate } from './format';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface DiaResumen {
  ingresos: number;
  egresos: number;
  neto: number;
  cantidad: number;
}

export const DIA_VACIO: DiaResumen = { ingresos: 0, egresos: 0, neto: 0, cantidad: 0 };

/** "YYYY-MM" ± n meses. */
export function moverMes(mes: string, n: number): string {
  const d = parseISODate(`${mes}-01`) ?? new Date();
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7);
}

/**
 * Celdas del mes en semanas de lunes a domingo. `null` = relleno antes del día 1 o
 * después del último. Siempre múltiplo de 7.
 */
export function grillaMes(mes: string): (string | null)[] {
  const d = parseISODate(`${mes}-01`);
  if (!d) return [];
  const y = d.getFullYear();
  const m = d.getMonth();
  const offset = (d.getDay() + 6) % 7; // lunes = 0
  const diasMes = new Date(y, m + 1, 0).getDate();
  const celdas: (string | null)[] = Array.from({ length: offset }, () => null);
  for (let i = 1; i <= diasMes; i++) celdas.push(toISODate(new Date(y, m, i)));
  while (celdas.length % 7) celdas.push(null);
  return celdas;
}

/** Totales por fecha (solo del mes pedido). */
export function totalesPorDia(movs: Movimiento[], mes: string): Map<string, DiaResumen> {
  const acc = new Map<string, DiaResumen>();
  for (const m of movs) {
    if (!m.fecha.startsWith(mes)) continue;
    const d = acc.get(m.fecha) ?? { ...DIA_VACIO };
    if (m.tipo === 'INGRESO') d.ingresos += m.monto;
    else d.egresos += m.monto;
    d.cantidad += 1;
    acc.set(m.fecha, d);
  }
  for (const [k, d] of acc) acc.set(k, { ingresos: r2(d.ingresos), egresos: r2(d.egresos), neto: r2(d.ingresos - d.egresos), cantidad: d.cantidad });
  return acc;
}

/** Suma de un conjunto de días (resumen del mes). */
export function sumarDias(dias: Iterable<DiaResumen>): DiaResumen {
  let ingresos = 0;
  let egresos = 0;
  let cantidad = 0;
  for (const d of dias) {
    ingresos += d.ingresos;
    egresos += d.egresos;
    cantidad += d.cantidad;
  }
  return { ingresos: r2(ingresos), egresos: r2(egresos), neto: r2(ingresos - egresos), cantidad };
}

export function etiquetaMesLarga(mes: string): string {
  const d = parseISODate(`${mes}-01`);
  if (!d) return mes;
  const t = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function etiquetaDiaLarga(iso: string): string {
  const d = parseISODate(iso);
  if (!d) return iso;
  const t = d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
