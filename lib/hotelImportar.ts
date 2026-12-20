/**
 * Importación de la planilla mensual del hotel (hojas "Ingresos" y "Egresos") a la caja interna.
 * Lógica pura: recibe las celdas ya leídas (ver planillas.ts) y devuelve qué se va a guardar,
 * qué ya estaba cargado y qué filas tienen problemas. Todo entra como Privado.
 *
 * Formato esperado (el de la planilla de recepción):
 *   Ingresos: FECHA | TURNO | RECEPCIONISTA | EFECTIVO | TARJETA | TURNOS  (las columnas de totales se ignoran)
 *   Egresos:  FECHA | CATEGORIA | DETALLE | MONTO
 * Las columnas se reconocen por el título, en cualquier orden; un CSV trae una sola de las dos tablas.
 */
import { parseISODate } from './format';
import { MONTO_MAXIMO } from './validation';
import {
  CATEGORIA_CIERRE,
  CATEGORIAS_HOTEL,
  esRetiroInterno,
  TURNO_RECEPCION_LABEL,
  type MovimientoInterno,
  type NuevoMovimientoInterno,
  type TurnoRecepcion,
} from './hotel';
import type { Celda, Hoja } from './planillas';

export interface CierreImportado {
  hoja: string;
  fila: number;
  fecha: string;
  turno: TurnoRecepcion;
  recepcionista: string | null;
  efectivo: number;
  tarjeta: number;
  cantidad: number | null;
  /** Ya hay un cierre de ese día y turno en la caja: no se vuelve a guardar. */
  yaCargado: boolean;
}

export interface EgresoImportado {
  hoja: string;
  fila: number;
  mov: NuevoMovimientoInterno;
  yaCargado: boolean;
}

export interface Problema {
  hoja: string;
  /** Fila de la planilla (como la ve Ceci: la 1 es la de títulos). */
  fila: number;
  grave: boolean;
  texto: string;
}

export interface AnalisisImportacion {
  cierres: CierreImportado[];
  egresos: EgresoImportado[];
  problemas: Problema[];
  /** Hojas reconocidas, con su tipo. */
  hojas: { nombre: string; tipo: 'Ingresos' | 'Egresos' }[];
  desde: string | null;
  hasta: string | null;
}

// ---------------------------------------------------------------------------
// Normalización de celdas
// ---------------------------------------------------------------------------

const clave = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const texto = (c: Celda | undefined): string => (c === null || c === undefined ? '' : String(c).trim().replace(/\s+/g, ' '));

/** Fecha de una celda: número de serie de Excel, "1/12/2026", "01-12-26" o "2026-12-01". */
export function fechaDeCelda(c: Celda | undefined): string | null {
  if (typeof c === 'number') {
    // Serie de Excel (días desde 1899-12-30): entre 1954 y 2119.
    if (c < 20000 || c > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const s = texto(c);
  let iso: string | null = null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(s);
  if (m) iso = `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (m) {
    const anio = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    iso = `${anio}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  }
  if (!iso || !parseISODate(iso)) return null;
  // Fecha real (sin 31/02 ni 32/12): al armarla tiene que dar el mismo día.
  const [y, mo, d] = iso.split('-').map(Number) as [number, number, number];
  const real = new Date(Date.UTC(y, mo - 1, d));
  return real.getUTCFullYear() === y && real.getUTCMonth() === mo - 1 && real.getUTCDate() === d && y >= 2000 && y <= 2100 ? iso : null;
}

/**
 * Monto de una celda: número, "$237,500.00" (formato de la planilla), "237.500,50" o "237500".
 * `null` si está vacía; `NaN` si tiene texto que no es un monto.
 */
export function montoDeCelda(c: Celda | undefined): number | null {
  if (typeof c === 'number') return Math.round(c * 100) / 100;
  let s = texto(c).replace(/[$\s]/g, '').replace(/^ARS/i, '');
  if (!s || s === '-') return null;
  const negativo = /^\(.*\)$/.test(s) || s.startsWith('-');
  s = s.replace(/[()-]/g, '');
  const coma = s.lastIndexOf(',');
  const punto = s.lastIndexOf('.');
  let normal: string;
  if (coma >= 0 && punto >= 0) {
    // El último separador es el decimal.
    normal = coma > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (coma >= 0) {
    normal = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (punto >= 0) {
    normal = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
  } else normal = s;
  if (!/^\d+(\.\d+)?$/.test(normal)) return Number.NaN;
  const n = Math.round(Number(normal) * 100) / 100;
  return negativo ? -n : n;
}

const turnoDeCelda = (c: Celda | undefined): TurnoRecepcion | null => {
  const k = clave(texto(c));
  if (k === 'manana' || k === 'm' || k === 'turno manana') return 'MANANA';
  if (k === 'tarde' || k === 't' || k === 'turno tarde') return 'TARDE';
  if (k === 'noche' || k === 'n' || k === 'turno noche') return 'NOCHE';
  return null;
};

/** "ANA PAULA" → "Ana Paula"; "maría josé" → "María José". */
export const nombrePropio = (s: string) =>
  texto(s)
    .toLocaleLowerCase('es-AR')
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, l: string) => sep + l.toLocaleUpperCase('es-AR'));

const ALIAS_CATEGORIA: Record<string, string> = {
  'retiro socio': 'Retiro de socio',
  'retiros socio': 'Retiro de socio',
  'retiro de socios': 'Retiro de socio',
  sueldo: 'Sueldos',
  'servicios': 'Servicios públicos',
  'servicio publico': 'Servicios públicos',
  bebidas: 'Bebidas / snacks',
  snacks: 'Bebidas / snacks',
};

/** Categoría de la planilla ("SERVICIOS PUBLICOS") → la de la caja ("Servicios públicos"). */
export function categoriaEgreso(raw: string): string {
  const k = clave(raw);
  const conocida = CATEGORIAS_HOTEL.EGRESO.find((c) => clave(c) === k);
  if (conocida) return conocida;
  if (ALIAS_CATEGORIA[k]) return ALIAS_CATEGORIA[k]!;
  const libre = nombrePropio(raw).slice(0, 40).trim();
  return libre.length >= 2 ? libre[0]!.toLocaleUpperCase('es-AR') + libre.slice(1).toLocaleLowerCase('es-AR') : 'Otros egresos';
}

// ---------------------------------------------------------------------------
// Reconocimiento de tablas
// ---------------------------------------------------------------------------

type Columnas<K extends string> = Record<K, number>;

const COLUMNAS_INGRESOS = {
  fecha: ['fecha', 'dia'],
  turno: ['turno', 'turno recepcion'],
  recepcionista: ['recepcionista', 'recepcion', 'responsable'],
  efectivo: ['efectivo'],
  tarjeta: ['tarjeta', 'tarjetas', 'debito credito'],
  cantidad: ['turnos', 'cantidad de turnos', 'cant turnos', 'cantidad'],
} as const;
const COLUMNAS_EGRESOS = {
  fecha: ['fecha', 'dia'],
  categoria: ['categoria', 'rubro'],
  detalle: ['detalle', 'descripcion', 'concepto'],
  monto: ['monto', 'importe', 'total'],
} as const;

function buscarEncabezado<K extends string>(
  filas: Celda[][],
  def: Record<K, readonly string[]>,
  obligatorias: readonly NoInfer<K>[],
): { fila: number; cols: Partial<Columnas<K>> } | null {
  for (let i = 0; i < Math.min(filas.length, 15); i++) {
    const titulos = (filas[i] ?? []).map((c) => clave(texto(c)));
    const cols: Partial<Columnas<K>> = {};
    for (const k of Object.keys(def) as K[]) {
      const idx = titulos.findIndex((t) => def[k].includes(t));
      if (idx >= 0) cols[k] = idx;
    }
    if (obligatorias.every((k) => cols[k] !== undefined)) return { fila: i, cols };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Análisis
// ---------------------------------------------------------------------------

export function analizarPlanilla(hojas: readonly Hoja[]): AnalisisImportacion {
  const r: AnalisisImportacion = { cierres: [], egresos: [], problemas: [], hojas: [], desde: null, hasta: null };
  const vistos = new Map<string, number>();
  const problema = (hoja: string, fila: number, textoProblema: string, grave = true) =>
    r.problemas.push({ hoja, fila, grave, texto: textoProblema });

  for (const h of hojas) {
    const ing = buscarEncabezado(h.filas, COLUMNAS_INGRESOS, ['fecha', 'turno', 'efectivo']);
    const egr = ing ? null : buscarEncabezado(h.filas, COLUMNAS_EGRESOS, ['fecha', 'categoria', 'monto']);
    if (ing) {
      r.hojas.push({ nombre: h.nombre, tipo: 'Ingresos' });
      const c = ing.cols;
      const celda = (f: Celda[], k: keyof typeof COLUMNAS_INGRESOS) => (c[k] === undefined ? null : f[c[k]!]);
      h.filas.forEach((f, i) => {
        if (i <= ing.fila) return;
        const nro = i + 1;
        const ef = montoDeCelda(celda(f, 'efectivo'));
        const ta = montoDeCelda(celda(f, 'tarjeta'));
        const conMontos = (ef !== null && ef !== 0) || (ta !== null && ta !== 0);
        const fecha = fechaDeCelda(celda(f, 'fecha'));
        // Filas de plantilla vacías, totales y resumen mensual: se saltean sin avisar.
        if (!fecha) {
          if (conMontos && texto(celda(f, 'fecha'))) problema(h.nombre, nro, `Fecha no válida ("${texto(celda(f, 'fecha'))}").`);
          else if (conMontos && !texto(celda(f, 'fecha')) && turnoDeCelda(celda(f, 'turno'))) problema(h.nombre, nro, 'Falta la fecha.');
          return;
        }
        if (!conMontos) {
          if (ef === null && ta === null) return; // turno sin cargar todavía
        }
        if (Number.isNaN(ef) || Number.isNaN(ta)) return problema(h.nombre, nro, 'Efectivo o tarjeta no es un monto válido.');
        if ((ef ?? 0) < 0 || (ta ?? 0) < 0) return problema(h.nombre, nro, 'Hay un monto negativo.');
        if ((ef ?? 0) > MONTO_MAXIMO || (ta ?? 0) > MONTO_MAXIMO) return problema(h.nombre, nro, 'Monto demasiado grande.');
        if (!conMontos) return problema(h.nombre, nro, 'Efectivo y tarjeta en cero: se omite.', false);
        const turno = turnoDeCelda(celda(f, 'turno'));
        if (!turno) return problema(h.nombre, nro, texto(celda(f, 'turno')) ? `Turno no reconocido ("${texto(celda(f, 'turno'))}").` : 'Falta el turno.');
        const k = `${fecha}|${turno}`;
        if (vistos.has(k))
          return problema(h.nombre, nro, `El turno ${TURNO_RECEPCION_LABEL[turno].toLowerCase()} del ${fecha.split('-').reverse().join('/')} está repetido (fila ${vistos.get(k)}).`);
        vistos.set(k, nro);
        const rec = nombrePropio(texto(celda(f, 'recepcionista'))).slice(0, 40).trim();
        const cantRaw = celda(f, 'cantidad');
        const cant = montoDeCelda(cantRaw);
        let cantidad: number | null = null;
        if (cant !== null && Number.isInteger(cant) && cant >= 0 && cant <= 10000) cantidad = cant;
        else if (cant !== null) problema(h.nombre, nro, `Cantidad de turnos no válida ("${texto(cantRaw)}"): se deja vacía.`, false);
        r.cierres.push({ hoja: h.nombre, fila: nro, fecha, turno, recepcionista: rec || null, efectivo: ef ?? 0, tarjeta: ta ?? 0, cantidad, yaCargado: false });
      });
    } else if (egr) {
      r.hojas.push({ nombre: h.nombre, tipo: 'Egresos' });
      const c = egr.cols;
      const celda = (f: Celda[], k: keyof typeof COLUMNAS_EGRESOS) => (c[k] === undefined ? null : f[c[k]!]);
      h.filas.forEach((f, i) => {
        if (i <= egr.fila) return;
        const nro = i + 1;
        const fechaTxt = texto(celda(f, 'fecha'));
        const cat = texto(celda(f, 'categoria'));
        const det = texto(celda(f, 'detalle')).slice(0, 280);
        const montoCelda = celda(f, 'monto');
        const fecha = fechaDeCelda(celda(f, 'fecha'));
        if (!fecha) {
          // Filas vacías y la de "TOTAL EGRESOS".
          if (!fechaTxt && !cat && !det) return;
          if (/^total/i.test(fechaTxt)) return;
          if (!fechaTxt && montoCelda === null) return;
          return problema(h.nombre, nro, fechaTxt ? `Fecha no válida ("${fechaTxt}").` : 'Falta la fecha.');
        }
        let monto = montoDeCelda(montoCelda);
        let medio: NuevoMovimientoInterno['medio_pago'] = 'EFECTIVO';
        if (monto === null) return problema(h.nombre, nro, `Sin monto${det ? ` (${det})` : ''}: se omite.`, false);
        if (Number.isNaN(monto)) {
          // "TRANSFERENCIA" en la columna del monto, con el importe escrito en el detalle.
          const t = clave(texto(montoCelda));
          const enDetalle = /\$?\s*(\d[\d.,]*\d|\d)\s*$/.exec(det)?.[1];
          const delDetalle = enDetalle ? montoDeCelda(enDetalle) : null;
          if (t.startsWith('transf') && delDetalle !== null && !Number.isNaN(delDetalle) && delDetalle >= 100) {
            monto = delDetalle;
            medio = 'TRANSFERENCIA';
            problema(h.nombre, nro, `Pagado por transferencia: se tomó el monto del detalle (${det}).`, false);
          } else return problema(h.nombre, nro, `El monto no es un número ("${texto(montoCelda)}").`);
        } else if (/transf/i.test(det)) medio = 'TRANSFERENCIA';
        if (monto <= 0) return problema(h.nombre, nro, 'El monto tiene que ser mayor a cero.');
        if (monto > MONTO_MAXIMO) return problema(h.nombre, nro, 'Monto demasiado grande.');
        let categoria = 'Otros egresos';
        if (cat) categoria = categoriaEgreso(cat);
        else problema(h.nombre, nro, `Sin categoría${det ? ` (${det})` : ''}: se carga como "Otros egresos".`, false);
        r.egresos.push({
          hoja: h.nombre,
          fila: nro,
          yaCargado: false,
          mov: {
            fecha,
            tipo: 'EGRESO',
            categoria,
            descripcion: det || null,
            monto,
            medio_pago: medio,
            turno_recepcion: null,
            recepcionista: null,
            cantidad_turnos: null,
          },
        });
      });
    }
  }

  const fechas = [...r.cierres.map((x) => x.fecha), ...r.egresos.map((x) => x.mov.fecha)].sort();
  r.desde = fechas[0] ?? null;
  r.hasta = fechas.at(-1) ?? null;
  r.problemas.sort((a, b) => Number(b.grave) - Number(a.grave) || a.hoja.localeCompare(b.hoja) || a.fila - b.fila);
  return r;
}

// ---------------------------------------------------------------------------
// Duplicados contra lo que ya está en la caja
// ---------------------------------------------------------------------------

const claveEgreso = (m: Pick<NuevoMovimientoInterno, 'fecha' | 'categoria' | 'descripcion' | 'monto'>) =>
  `${m.fecha}|${clave(m.categoria)}|${m.monto.toFixed(2)}|${clave(m.descripcion ?? '')}`;

/**
 * Marca lo que ya está cargado: un cierre si ya existe ese día y turno; un egreso si ya hay uno
 * con la misma fecha, categoría, detalle y monto (contando repeticiones: si la planilla tiene dos
 * iguales y la caja uno, se importa uno solo).
 */
export function marcarCargados(a: AnalisisImportacion, existentes: readonly MovimientoInterno[]): AnalisisImportacion {
  const turnos = new Set(existentes.filter((m) => m.tipo === 'INGRESO' && m.turno_recepcion).map((m) => `${m.fecha}|${m.turno_recepcion}`));
  const egresos = new Map<string, number>();
  for (const m of existentes) if (m.tipo === 'EGRESO') egresos.set(claveEgreso(m), (egresos.get(claveEgreso(m)) ?? 0) + 1);
  return {
    ...a,
    cierres: a.cierres.map((c) => ({ ...c, yaCargado: turnos.has(`${c.fecha}|${c.turno}`) })),
    egresos: a.egresos.map((e) => {
      const k = claveEgreso(e.mov);
      const quedan = egresos.get(k) ?? 0;
      if (quedan > 0) egresos.set(k, quedan - 1);
      return { ...e, yaCargado: quedan > 0 };
    }),
  };
}

/** Filas a insertar: cada cierre en efectivo y tarjeta por separado (igual que la carga manual). */
export function filasAImportar(a: AnalisisImportacion): NuevoMovimientoInterno[] {
  const filas: NuevoMovimientoInterno[] = [];
  for (const c of a.cierres) {
    if (c.yaCargado) continue;
    const base = { fecha: c.fecha, tipo: 'INGRESO' as const, categoria: CATEGORIA_CIERRE, descripcion: null, turno_recepcion: c.turno, recepcionista: c.recepcionista };
    let primera = true;
    for (const [medio, monto] of [
      ['EFECTIVO', c.efectivo],
      ['TARJETA', c.tarjeta],
    ] as const) {
      if (monto > 0) {
        filas.push({ ...base, monto, medio_pago: medio, cantidad_turnos: primera ? c.cantidad : null });
        primera = false;
      }
    }
  }
  for (const e of a.egresos) if (!e.yaCargado) filas.push(e.mov);
  return filas;
}

export interface ResumenImportacion {
  cierresNuevos: number;
  efectivo: number;
  tarjeta: number;
  turnos: number;
  egresosNuevos: number;
  egresos: number;
  retiros: number;
  yaCargados: number;
  errores: number;
  avisos: number;
  movimientos: number;
}

export function resumenImportacion(a: AnalisisImportacion): ResumenImportacion {
  const cierres = a.cierres.filter((c) => !c.yaCargado);
  const egresos = a.egresos.filter((e) => !e.yaCargado);
  return {
    cierresNuevos: cierres.length,
    efectivo: cierres.reduce((s, c) => s + c.efectivo, 0),
    tarjeta: cierres.reduce((s, c) => s + c.tarjeta, 0),
    turnos: cierres.reduce((s, c) => s + (c.cantidad ?? 0), 0),
    egresosNuevos: egresos.length,
    egresos: egresos.reduce((s, e) => s + e.mov.monto, 0),
    retiros: egresos.filter((e) => esRetiroInterno(e.mov)).reduce((s, e) => s + e.mov.monto, 0),
    yaCargados: a.cierres.length - cierres.length + a.egresos.length - egresos.length,
    errores: a.problemas.filter((p) => p.grave).length,
    avisos: a.problemas.filter((p) => !p.grave).length,
    movimientos: filasAImportar(a).length,
  };
}

