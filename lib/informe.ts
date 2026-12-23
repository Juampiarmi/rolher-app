/**
 * Informe para el contador: datos puros (sin I/O) que alimentan la vista imprimible,
 * el PDF descargable y el CSV. Una sola fuente de verdad para los tres formatos.
 */
import {
  CAJA_LABEL,
  MEDIOS_PAGO,
  MEDIO_PAGO_LABEL,
  esRetiro,
  type MedioPago,
  type Movimiento,
  type Traspaso,
} from './types';
import { hoyISO, parseISODate, toISODate } from './format';
import { UNIDADES_OPERATIVAS } from './analitica';
import { SEP, celdaNumero, celdaTexto } from './movimientos';
import {
  SEDE_LABEL,
  UNIDAD_CON_SEDE,
  enFiltroUnidad,
  etiquetaFiltroUnidad,
  etiquetaUnidadMovimiento,
  partirFiltroUnidad,
  tieneSede,
  type Sede,
} from './sedes';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const PERIODOS_INFORME = ['MES', 'MES_ANTERIOR', 'RANGO'] as const;
export type PeriodoInforme = (typeof PERIODOS_INFORME)[number];

export const PERIODO_INFORME_LABEL: Record<PeriodoInforme, string> = {
  MES: 'Este mes',
  MES_ANTERIOR: 'Mes anterior',
  RANGO: 'Rango personalizado',
};

export interface ParamsInforme {
  desde: string;
  hasta: string;
  /** "" = todas las unidades; "UBER" = UBER total; "UBER:SALTA" / "UBER:TUCUMAN" = una plaza. */
  unidad: string;
}

/** Rango de fechas de un período del informe. "Este mes" va completo (del 1 al último día). */
export function rangoInforme(p: PeriodoInforme, desde = '', hasta = '', hoy = hoyISO()): { desde: string; hasta: string } {
  const d = parseISODate(hoy) ?? new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  if (p === 'MES') return { desde: toISODate(new Date(y, m, 1)), hasta: toISODate(new Date(y, m + 1, 0)) };
  if (p === 'MES_ANTERIOR') return { desde: toISODate(new Date(y, m - 1, 1)), hasta: toISODate(new Date(y, m, 0)) };
  return { desde, hasta };
}

/** Error legible o null. */
export function validarParamsInforme(p: ParamsInforme): string | null {
  if (!p.desde || !parseISODate(p.desde)) return 'Elegí la fecha "Desde".';
  if (!p.hasta || !parseISODate(p.hasta)) return 'Elegí la fecha "Hasta".';
  if (p.desde > p.hasta) return '"Desde" no puede ser posterior a "Hasta".';
  return null;
}

export interface FilaUnidad {
  unidad: string;
  ingresos: number;
  egresos: number;
  retiros: number;
  /** Ingresos − egresos operativos. */
  resultado: number;
}

export interface FilaMedio {
  medio: MedioPago;
  ingresos: number;
  /** Todo lo que salió por ese medio (operativos + retiros): es lo que hay que conciliar. */
  egresos: number;
  neto: number;
  cantidad: number;
}

export interface FilaDetalle {
  id: string;
  fecha: string;
  unidad: string;
  tipo: 'Ingreso' | 'Egreso' | 'Retiro';
  categoria: string;
  patente: string;
  descripcion: string;
  medio: string;
  cuotas: number;
  /** Con signo: + ingreso, − egreso o retiro. */
  monto: number;
}

export interface Informe {
  params: ParamsInforme;
  emitido: string;
  resumen: {
    ingresos: number;
    egresos: number;
    retiros: number;
    resultado: number;
    /** Resultado − retiros: lo que queda en el negocio después de los retiros. */
    despuesDeRetiros: number;
    margen: number | null;
    cantidad: number;
    ventasEnCuotas: number;
  };
  porUnidad: FilaUnidad[];
  totalUnidades: FilaUnidad;
  /** Desglose de UBER por plaza (vacío si el informe no incluye UBER). `unidad` = "UBER · Tucumán". */
  porPlaza: (FilaUnidad & { sede: Sede; cantidad: number })[];
  porMedio: FilaMedio[];
  totalMedios: FilaMedio;
  traspasos: { fecha: string; unidad: string; detalle: string; monto: number }[];
  detalle: FilaDetalle[];
}

const enRango = (f: string, p: ParamsInforme) => f >= p.desde && f <= p.hasta;

export function construirInforme(
  movs: Movimiento[],
  patentes: Map<string, string>,
  traspasos: Traspaso[],
  params: ParamsInforme,
  emitido = hoyISO(),
): Informe {
  const sel = movs
    .filter((m) => enRango(m.fecha, params) && enFiltroUnidad(m, params.unidad))
    .sort((a, b) => (a.fecha === b.fecha ? a.created_at.localeCompare(b.created_at) : a.fecha.localeCompare(b.fecha)));

  // Por unidad: siempre las operativas + ESTRUCTURA (o solo la elegida).
  const filtro = partirFiltroUnidad(params.unidad);
  const unidades = filtro.unidad ? [filtro.unidad] : [...UNIDADES_OPERATIVAS, 'ESTRUCTURA'];
  const incluyeUber = !filtro.unidad || filtro.unidad === UNIDAD_CON_SEDE;
  const sedesInforme: Sede[] = !incluyeUber ? [] : filtro.sede ? [filtro.sede] : ['TUCUMAN', 'SALTA'];
  const pAcc = new Map(
    sedesInforme.map((s) => [s, { sede: s, unidad: `${UNIDAD_CON_SEDE} · ${SEDE_LABEL[s]}`, ingresos: 0, egresos: 0, retiros: 0, resultado: 0, cantidad: 0 }]),
  );
  const uAcc = new Map<string, FilaUnidad>(unidades.map((u) => [u, { unidad: u, ingresos: 0, egresos: 0, retiros: 0, resultado: 0 }]));
  const mAcc = new Map<MedioPago, FilaMedio>(MEDIOS_PAGO.map((m) => [m, { medio: m, ingresos: 0, egresos: 0, neto: 0, cantidad: 0 }]));
  let ingresos = 0;
  let egresos = 0;
  let retiros = 0;
  let ventasEnCuotas = 0;

  const detalle: FilaDetalle[] = sel.map((m) => {
    const retiro = esRetiro(m);
    const u = uAcc.get(m.unidad) ?? { unidad: m.unidad, ingresos: 0, egresos: 0, retiros: 0, resultado: 0 };
    const md = mAcc.get(m.medio_pago);
    if (m.tipo === 'INGRESO') {
      ingresos += m.monto;
      u.ingresos += m.monto;
      if (md) md.ingresos += m.monto;
      if (m.cuotas > 1) ventasEnCuotas += m.monto;
    } else {
      if (retiro) {
        retiros += m.monto;
        u.retiros += m.monto;
      } else {
        egresos += m.monto;
        u.egresos += m.monto;
      }
      if (md) md.egresos += m.monto;
    }
    if (md) md.cantidad += 1;
    uAcc.set(m.unidad, u);
    const pl = tieneSede(m.unidad) ? pAcc.get(m.sede) : undefined;
    if (pl) {
      pl.cantidad += 1;
      if (m.tipo === 'INGRESO') pl.ingresos += m.monto;
      else if (retiro) pl.retiros += m.monto;
      else pl.egresos += m.monto;
    }
    return {
      id: m.id,
      fecha: m.fecha,
      unidad: etiquetaUnidadMovimiento(m),
      tipo: m.tipo === 'INGRESO' ? 'Ingreso' : retiro ? 'Retiro' : 'Egreso',
      categoria: m.categoria,
      patente: m.vehiculo_id ? patentes.get(m.vehiculo_id) ?? '' : '',
      descripcion: m.descripcion ?? '',
      medio: MEDIO_PAGO_LABEL[m.medio_pago] + (m.cuotas > 1 ? ` (${m.cuotas} cuotas)` : ''),
      cuotas: m.cuotas,
      monto: m.tipo === 'INGRESO' ? m.monto : -m.monto,
    };
  });

  const porUnidad = [...uAcc.values()].map((u) => ({
    unidad: u.unidad,
    ingresos: r2(u.ingresos),
    egresos: r2(u.egresos),
    retiros: r2(u.retiros),
    resultado: r2(u.ingresos - u.egresos),
  }));
  const porMedio = [...mAcc.values()].map((m) => ({ ...m, ingresos: r2(m.ingresos), egresos: r2(m.egresos), neto: r2(m.ingresos - m.egresos) }));
  const resultado = r2(ingresos - egresos);

  return {
    params,
    emitido,
    resumen: {
      ingresos: r2(ingresos),
      egresos: r2(egresos),
      retiros: r2(retiros),
      resultado,
      despuesDeRetiros: r2(resultado - retiros),
      margen: ingresos > 0 ? resultado / ingresos : null,
      cantidad: sel.length,
      ventasEnCuotas: r2(ventasEnCuotas),
    },
    porUnidad,
    totalUnidades: porUnidad.reduce(
      (t, u) => ({
        unidad: 'Total',
        ingresos: r2(t.ingresos + u.ingresos),
        egresos: r2(t.egresos + u.egresos),
        retiros: r2(t.retiros + u.retiros),
        resultado: r2(t.resultado + u.resultado),
      }),
      { unidad: 'Total', ingresos: 0, egresos: 0, retiros: 0, resultado: 0 },
    ),
    porPlaza: [...pAcc.values()].map((p) => ({
      ...p,
      ingresos: r2(p.ingresos),
      egresos: r2(p.egresos),
      retiros: r2(p.retiros),
      resultado: r2(p.ingresos - p.egresos),
    })),
    porMedio,
    totalMedios: porMedio.reduce(
      (t, m) => ({ ...t, ingresos: r2(t.ingresos + m.ingresos), egresos: r2(t.egresos + m.egresos), neto: r2(t.neto + m.neto), cantidad: t.cantidad + m.cantidad }),
      { medio: 'EFECTIVO' as MedioPago, ingresos: 0, egresos: 0, neto: 0, cantidad: 0 },
    ),
    traspasos: traspasos
      .filter((t) => enRango(t.fecha, params) && enFiltroUnidad(t, params.unidad))
      .sort((a, b) => a.fecha.localeCompare(b.fecha))
      .map((t) => ({
        fecha: t.fecha,
        unidad: t.unidad,
        detalle: `${CAJA_LABEL[t.origen]} a ${CAJA_LABEL[t.destino]}${t.descripcion ? ` · ${t.descripcion}` : ''}`,
        monto: t.monto,
      })),
    detalle,
  };
}

/** "01/12/2026" */
export const fechaCorta = (iso: string) => (iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);

/** Nombre de la fila de unidad: con una sola plaza elegida, "UBER · Salta". */
export const etiquetaFilaUnidad = (inf: Informe, unidad: string) =>
  unidad === UNIDAD_CON_SEDE && inf.porPlaza.length === 1 && inf.porPlaza[0] ? inf.porPlaza[0].unidad : unidad;

/** Filas de plaza que van debajo de UBER (solo si se ven las dos). */
export const plazasBajoUber = (inf: Informe) => (inf.porPlaza.length > 1 ? inf.porPlaza : []);

/** "UBER Salta", "UBER", "Todas"… */
export const textoUnidadInforme = (p: ParamsInforme) => etiquetaFiltroUnidad(p.unidad);

export function textoPeriodo(p: ParamsInforme): string {
  return `${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`;
}

export function nombreArchivoInforme(p: ParamsInforme, ext: 'pdf' | 'csv'): string {
  return `rolher-informe-${p.unidad ? p.unidad.toLowerCase().replace(':', '-') + '-' : ''}${p.desde}_a_${p.hasta}.${ext}`;
}

/** Querystring para /informe. */
export function queryInforme(p: ParamsInforme): string {
  const q = new URLSearchParams({ desde: p.desde, hasta: p.hasta });
  if (p.unidad) q.set('unidad', p.unidad);
  return q.toString();
}

/** CSV del período (mismo formato que el resto de las exportaciones: `;`, coma decimal, BOM). */
export function informeACsv(inf: Informe): string {
  const encabezado = ['Fecha', 'Unidad', 'Tipo', 'Categoría', 'Patente', 'Descripción', 'Medio de pago', 'Cuotas', 'Monto', 'Monto con signo'];
  const filas = inf.detalle.map((d) =>
    [
      celdaTexto(fechaCorta(d.fecha)),
      celdaTexto(d.unidad),
      celdaTexto(d.tipo === 'Retiro' ? 'Retiro de socio' : d.tipo),
      celdaTexto(d.categoria),
      celdaTexto(d.patente),
      celdaTexto(d.descripcion),
      celdaTexto(d.medio),
      String(d.cuotas),
      celdaNumero(Math.abs(d.monto)),
      celdaNumero(d.monto),
    ].join(SEP),
  );
  return '\ufeff' + [encabezado.map(celdaTexto).join(SEP), ...filas].join('\r\n') + '\r\n';
}
