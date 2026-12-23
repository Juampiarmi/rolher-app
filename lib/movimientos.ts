/**
 * Filtros combinables, totales y exportación CSV del listado de movimientos.
 * Todo es puro (sin I/O ni React) para poder testearlo y reutilizarlo.
 */
import { SEDE_LABEL, enFiltroUnidad, etiquetaUnidadMovimiento, tieneSede } from './sedes';
import { MEDIO_PAGO_LABEL, MEDIOS_PAGO, type MedioPago, type Movimiento, type TipoMovimiento, type Vehiculo } from './types';
import { hoyISO, parseISODate, sumarDias, toISODate } from './format';

// ---------------------------------------------------------------------------
// Estado de filtros
// ---------------------------------------------------------------------------

export type FiltroTipo = 'TODOS' | TipoMovimiento;

export const PERIODOS = ['HOY', 'SEMANA', 'MES', 'MES_ANTERIOR', 'TODO', 'RANGO'] as const;
export type Periodo = (typeof PERIODOS)[number];

export const PERIODO_LABEL: Record<Periodo, string> = {
  HOY: 'Hoy',
  SEMANA: 'Esta semana',
  MES: 'Este mes',
  MES_ANTERIOR: 'Mes anterior',
  TODO: 'Todo el historial',
  RANGO: 'Rango personalizado',
};

export interface FiltrosMovimientos {
  tipo: FiltroTipo;
  /** "" = todas las unidades */
  unidad: string;
  periodo: Periodo;
  /** Solo con periodo RANGO (YYYY-MM-DD o "") */
  desde: string;
  hasta: string;
  /** "" = todos los medios */
  medio: MedioPago | '';
  categoria: string;
  /** id del vehículo o "" */
  vehiculo: string;
  texto: string;
}

export const FILTROS_INICIALES: FiltrosMovimientos = {
  tipo: 'TODOS',
  unidad: '',
  periodo: 'MES',
  desde: '',
  hasta: '',
  medio: '',
  categoria: '',
  vehiculo: '',
  texto: '',
};

/** Cantidad de filtros activos dentro del panel "Más filtros" (tipo y unidad están siempre a la vista). */
export function filtrosAvanzadosActivos(f: FiltrosMovimientos): number {
  let n = 0;
  if (f.periodo !== FILTROS_INICIALES.periodo) n++;
  if (f.medio) n++;
  if (f.categoria) n++;
  if (f.vehiculo) n++;
  if (f.texto.trim()) n++;
  return n;
}

export function hayFiltrosActivos(f: FiltrosMovimientos): boolean {
  return f.tipo !== 'TODOS' || f.unidad !== '' || filtrosAvanzadosActivos(f) > 0;
}

// ---------------------------------------------------------------------------
// Períodos
// ---------------------------------------------------------------------------

export interface Rango {
  desde: string | null;
  hasta: string | null;
  /** Mensaje si el rango personalizado es inválido (en ese caso no se filtra por fecha). */
  error: string | null;
}

/** Rango de fechas (inclusive) del período. La semana arranca el lunes. */
export function rangoPeriodo(f: Pick<FiltrosMovimientos, 'periodo' | 'desde' | 'hasta'>, hoy = hoyISO()): Rango {
  const d = parseISODate(hoy) ?? new Date();
  switch (f.periodo) {
    case 'HOY':
      return { desde: hoy, hasta: hoy, error: null };
    case 'SEMANA': {
      const offset = (d.getDay() + 6) % 7; // lunes = 0
      const lunes = sumarDias(hoy, -offset);
      return { desde: lunes, hasta: sumarDias(lunes, 6), error: null };
    }
    case 'MES':
      return {
        desde: toISODate(new Date(d.getFullYear(), d.getMonth(), 1)),
        hasta: toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
        error: null,
      };
    case 'MES_ANTERIOR':
      return {
        desde: toISODate(new Date(d.getFullYear(), d.getMonth() - 1, 1)),
        hasta: toISODate(new Date(d.getFullYear(), d.getMonth(), 0)),
        error: null,
      };
    case 'RANGO': {
      const desde = f.desde && parseISODate(f.desde) ? f.desde : null;
      const hasta = f.hasta && parseISODate(f.hasta) ? f.hasta : null;
      if (desde && hasta && desde > hasta)
        return { desde: null, hasta: null, error: '"Desde" es posterior a "Hasta": se muestran todas las fechas.' };
      return { desde, hasta, error: null };
    }
    case 'TODO':
    default:
      return { desde: null, hasta: null, error: null };
  }
}

// ---------------------------------------------------------------------------
// Aplicación de filtros
// ---------------------------------------------------------------------------

/** Minúsculas y sin acentos: "Nafta" encuentra "nafta" y "camión" encuentra "camion". */
export function normalizarTexto(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function patentePorId(vehiculos: Vehiculo[]): Map<string, string> {
  return new Map(vehiculos.map((v) => [v.id, v.patente]));
}

export function filtrarMovimientos(
  movs: Movimiento[],
  f: FiltrosMovimientos,
  patentes: Map<string, string>,
  hoy = hoyISO(),
): Movimiento[] {
  const { desde, hasta } = rangoPeriodo(f, hoy);
  // Varias palabras: todas deben aparecer ("nafta ypf").
  const terminos = normalizarTexto(f.texto).split(/\s+/).filter(Boolean);

  return movs.filter((m) => {
    if (f.tipo !== 'TODOS' && m.tipo !== f.tipo) return false;
    if (!enFiltroUnidad(m, f.unidad)) return false;
    if (desde && m.fecha < desde) return false;
    if (hasta && m.fecha > hasta) return false;
    if (f.medio && m.medio_pago !== f.medio) return false;
    if (f.categoria && m.categoria !== f.categoria) return false;
    if (f.vehiculo && m.vehiculo_id !== f.vehiculo) return false;
    if (terminos.length) {
      const patente = m.vehiculo_id ? patentes.get(m.vehiculo_id) ?? '' : '';
      const heno = normalizarTexto(
        [m.categoria, m.descripcion ?? '', etiquetaUnidadMovimiento(m), patente, MEDIO_PAGO_LABEL[m.medio_pago] ?? ''].join(' '),
      );
      if (!terminos.every((t) => heno.includes(t))) return false;
    }
    return true;
  });
}

/** Categorías presentes en los datos (opcionalmente solo de un tipo), ordenadas A-Z. */
export function categoriasDisponibles(movs: Movimiento[], tipo: FiltroTipo): string[] {
  const set = new Set<string>();
  for (const m of movs) if (tipo === 'TODOS' || m.tipo === tipo) set.add(m.categoria);
  return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
}

export interface Totales {
  cantidad: number;
  ingresos: number;
  egresos: number;
  neto: number;
}

export function totalesMovimientos(movs: Movimiento[]): Totales {
  let ingresos = 0;
  let egresos = 0;
  for (const m of movs) {
    if (m.tipo === 'INGRESO') ingresos += m.monto;
    else egresos += m.monto;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { cantidad: movs.length, ingresos: r(ingresos), egresos: r(egresos), neto: r(ingresos - egresos) };
}

/** Orden de auditoría: fecha descendente y, dentro del día, el último cargado primero. */
export function ordenarMovimientos(movs: Movimiento[]): Movimiento[] {
  return [...movs].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.created_at.localeCompare(a.created_at));
}

// ---------------------------------------------------------------------------
// Exportación CSV (compatible con Excel en español)
//   - separador ";" y coma decimal (Excel es-AR / es-ES lo abre en columnas)
//   - BOM UTF-8 para que respete tildes y "ñ"
//   - textos que empiezan con = + - @ se neutralizan (inyección de fórmulas)
// ---------------------------------------------------------------------------

export const SEP = ';';

export function celdaTexto(v: string): string {
  let s = v ?? '';
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const celdaNumero = (n: number) => n.toFixed(2).replace('.', ',');

function fechaAR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

export function movimientosACsv(movs: Movimiento[], patentes: Map<string, string>): string {
  const encabezado = [
    'Fecha',
    'Unidad',
    'Plaza',
    'Tipo',
    'Categoría',
    'Descripción',
    'Patente',
    'Medio de pago',
    'Cuotas',
    'Monto',
    'Monto con signo',
  ];
  const filas = movs.map((m) =>
    [
      celdaTexto(fechaAR(m.fecha)),
      celdaTexto(m.unidad),
      celdaTexto(tieneSede(m.unidad) ? SEDE_LABEL[m.sede] : ''),
      celdaTexto(m.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'),
      celdaTexto(m.categoria),
      celdaTexto(m.descripcion ?? ''),
      celdaTexto(m.vehiculo_id ? patentes.get(m.vehiculo_id) ?? '' : ''),
      celdaTexto(MEDIO_PAGO_LABEL[m.medio_pago] ?? m.medio_pago),
      String(m.cuotas),
      celdaNumero(m.monto),
      celdaNumero(m.tipo === 'INGRESO' ? m.monto : -m.monto),
    ].join(SEP),
  );
  return '﻿' + [encabezado.map(celdaTexto).join(SEP), ...filas].join('\r\n') + '\r\n';
}

export function nombreArchivoCsv(f: FiltrosMovimientos, hoy = hoyISO()): string {
  const partes = ['rolher', 'movimientos'];
  if (f.unidad) partes.push(f.unidad.toLowerCase().replace(':', '-'));
  if (f.tipo !== 'TODOS') partes.push(f.tipo === 'INGRESO' ? 'ingresos' : 'egresos');
  partes.push(hoy);
  return `${partes.join('-')}.csv`;
}

export const MEDIOS_FILTRO: readonly MedioPago[] = MEDIOS_PAGO;
