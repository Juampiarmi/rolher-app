/**
 * Módulo interno privado del hotel (GEA Suites). Lógica pura: sin Supabase ni React.
 * Los datos viven en tablas propias con RLS (solo `hotel_admin`) y solo pasan a
 * `movimientos` (unidad HOTEL) cuando se declaran explícitamente.
 */
import { parseISODate, sumarDias, toISODate } from './format';
import { CATEGORIAS, MEDIO_PAGO_LABEL, type MedioPago, type TipoMovimiento } from './types';
import { celdaNumero, celdaTexto, SEP } from './movimientos';
import { MONTO_MAXIMO, parseMonto, type Errores } from './validation';

export const NOMBRE_HOTEL = 'GEA Suites';

// ---------------------------------------------------------------------------
// Caja interna
// ---------------------------------------------------------------------------

export type EstadoInterno = 'PRIVADO' | 'DECLARADO';

/** Turnos de la recepción (cierre de caja), como en la planilla del hotel. */
export const TURNOS_RECEPCION = ['MANANA', 'TARDE', 'NOCHE'] as const;
export type TurnoRecepcion = (typeof TURNOS_RECEPCION)[number];
export const TURNO_RECEPCION_LABEL: Record<TurnoRecepcion, string> = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche' };
export const esTurnoRecepcion = (v: unknown): v is TurnoRecepcion =>
  typeof v === 'string' && (TURNOS_RECEPCION as readonly string[]).includes(v);

export interface MovimientoInterno {
  id: string;
  fecha: string;
  tipo: TipoMovimiento;
  categoria: string;
  descripcion: string | null;
  monto: number;
  medio_pago: MedioPago;
  turno_recepcion: TurnoRecepcion | null;
  recepcionista: string | null;
  cantidad_turnos: number | null;
  estado: EstadoInterno;
  rolher_movimiento_id: string | null;
  monto_declarado: number | null;
  declarado_at: string | null;
  declarado_por_email: string | null;
  created_at: string;
}

export type NuevoMovimientoInterno = Pick<
  MovimientoInterno,
  'fecha' | 'tipo' | 'categoria' | 'descripcion' | 'monto' | 'medio_pago' | 'turno_recepcion' | 'recepcionista' | 'cantidad_turnos'
>;

/** Categoría de los cierres de recepción (se declara como "Hospedaje" en RolHer). */
export const CATEGORIA_CIERRE = 'Hospedaje';

/** Sugerencias de la planilla del hotel (se puede escribir cualquier otra). */
export const CATEGORIAS_HOTEL: Record<TipoMovimiento, readonly string[]> = {
  INGRESO: ['Hospedaje', 'Seña / reserva', 'Bebidas / snacks', 'Otros ingresos'],
  EGRESO: [
    'Sueldos',
    'Mantenimiento',
    'Lavandería',
    'Servicios públicos',
    'Bebidas / snacks',
    'Retiro de socio',
    'Bordados',
    'Tarjeta ICBC',
    'Otros egresos',
  ],
};

const clave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Equivalencias habituales al declarar (categoría interna → oficial de RolHer). */
const MAPA_OFICIAL: Record<string, string> = {
  'sueldos mucamas': 'Sueldos',
  'servicios publicos': 'Servicios',
  lavanderia: 'Servicios',
  'bebidas / snacks': 'Insumos',
  'bebidas/snacks': 'Insumos',
  bordados: 'Insumos',
  'limpieza / insumos': 'Insumos',
  compras: 'Insumos',
  // Los retiros personales se declaran como "Retiro de socio": no cuentan como gasto operativo.
  'retiro socio': 'Retiro de socio',
  'retiro de socio': 'Retiro de socio',
  'sena / reserva': 'Hospedaje',
  turnos: 'Hospedaje',
};

/** ¿Es un retiro personal (no un gasto del hotel)? Acepta "Retiro socio" de la planilla vieja. */
export const esRetiroInterno = (m: { tipo: TipoMovimiento; categoria: string }) =>
  m.tipo === 'EGRESO' && ['retiro de socio', 'retiro socio'].includes(clave(m.categoria));

/** Categoría oficial sugerida para declarar: la misma si existe, una equivalente o "Otros…". */
export function categoriaOficialSugerida(interna: string, tipo: TipoMovimiento, oficiales: readonly string[]): string {
  const k = clave(interna);
  const igual = oficiales.find((o) => clave(o) === k);
  if (igual) return igual;
  const mapeada = MAPA_OFICIAL[k];
  const encontrada = mapeada && oficiales.find((o) => clave(o) === clave(mapeada));
  if (encontrada) return encontrada;
  const otros = tipo === 'INGRESO' ? 'Otros ingresos' : 'Otros egresos';
  return oficiales.find((o) => clave(o) === clave(otros)) ?? oficiales[0] ?? CATEGORIAS[tipo][0] ?? otros;
}

export interface TotalesCaja {
  ingresos: number;
  egresos: number;
  /** Parte de los egresos que son retiros de socio (gastos personales). */
  retiros: number;
  saldo: number;
  cantidad: number;
  privados: number;
  montoPrivado: number;
  declarados: number;
  montoDeclarado: number;
}

export function totalesCaja(movs: readonly MovimientoInterno[]): TotalesCaja {
  const t: TotalesCaja = { ingresos: 0, egresos: 0, retiros: 0, saldo: 0, cantidad: 0, privados: 0, montoPrivado: 0, declarados: 0, montoDeclarado: 0 };
  for (const m of movs) {
    if (m.tipo === 'INGRESO') t.ingresos += m.monto;
    else {
      t.egresos += m.monto;
      if (esRetiroInterno(m)) t.retiros += m.monto;
    }
    t.cantidad++;
    if (m.estado === 'DECLARADO') {
      t.declarados++;
      t.montoDeclarado += m.monto_declarado ?? m.monto;
    } else {
      t.privados++;
      t.montoPrivado += m.monto;
    }
  }
  t.saldo = t.ingresos - t.egresos;
  return t;
}

/** Movimientos de un mes (YYYY-MM) agrupados por día, del más reciente al más viejo. */
export function porDia(movs: readonly MovimientoInterno[]): { fecha: string; movs: MovimientoInterno[]; totales: TotalesCaja }[] {
  const grupos = new Map<string, MovimientoInterno[]>();
  for (const m of [...movs].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.created_at.localeCompare(a.created_at))) {
    const g = grupos.get(m.fecha);
    if (g) g.push(m);
    else grupos.set(m.fecha, [m]);
  }
  return [...grupos].map(([fecha, lista]) => ({ fecha, movs: lista, totales: totalesCaja(lista) }));
}

export interface MovimientoInternoForm {
  fecha: string;
  tipo: TipoMovimiento;
  categoria: string;
  monto: string;
  medio_pago: MedioPago;
  descripcion: string;
  /** Solo ingresos: datos opcionales del cierre de recepción. */
  turno_recepcion: TurnoRecepcion | '';
  recepcionista: string;
  cantidad_turnos: string;
}

export const formInternoVacio = (fecha: string, tipo: TipoMovimiento = 'EGRESO'): MovimientoInternoForm => ({
  fecha,
  tipo,
  categoria: '',
  monto: '',
  medio_pago: 'EFECTIVO',
  descripcion: '',
  turno_recepcion: '',
  recepcionista: '',
  cantidad_turnos: '',
});

export const formInternoDesde = (m: MovimientoInterno): MovimientoInternoForm => ({
  fecha: m.fecha,
  tipo: m.tipo,
  categoria: m.categoria,
  monto: String(m.monto).replace('.', ','),
  medio_pago: m.medio_pago,
  descripcion: m.descripcion ?? '',
  turno_recepcion: m.turno_recepcion ?? '',
  recepcionista: m.recepcionista ?? '',
  cantidad_turnos: m.cantidad_turnos === null ? '' : String(m.cantidad_turnos),
});

/** Cantidad de turnos: entero de 0 a 10.000 ("" = sin dato). */
function parseCantidad(raw: string): number | null | 'invalida' {
  const s = raw.trim();
  if (!s) return null;
  if (!/^\d{1,5}$/.test(s)) return 'invalida';
  const n = Number(s);
  return n > 10000 ? 'invalida' : n;
}

const limpiar = (s: string) => s.trim().replace(/\s+/g, ' ');

export function validarMovimientoInterno(f: MovimientoInternoForm): Errores<keyof MovimientoInternoForm> {
  const e: Errores<keyof MovimientoInternoForm> = {};
  if (!parseISODate(f.fecha)) e.fecha = 'Elegí una fecha válida.';
  const cat = limpiar(f.categoria);
  if (cat.length < 2) e.categoria = 'Escribí o elegí una categoría.';
  else if (cat.length > 40) e.categoria = 'Máximo 40 caracteres.';
  const monto = parseMonto(f.monto);
  if (monto === null) e.monto = 'Ingresá un monto válido (ej. 15.000 o 15000,50).';
  else if (monto <= 0) e.monto = 'El monto debe ser mayor a 0.';
  else if (monto > MONTO_MAXIMO) e.monto = 'El monto es demasiado grande.';
  if (f.descripcion.trim().length > 280) e.descripcion = 'Máximo 280 caracteres.';
  if (f.tipo === 'INGRESO') {
    if (limpiar(f.recepcionista).length > 40) e.recepcionista = 'Máximo 40 caracteres.';
    if (parseCantidad(f.cantidad_turnos) === 'invalida') e.cantidad_turnos = 'Número entero (ej. 12).';
  }
  return e;
}

export function internoDesdeForm(f: MovimientoInternoForm): NuevoMovimientoInterno {
  const ingreso = f.tipo === 'INGRESO';
  const cant = parseCantidad(f.cantidad_turnos);
  return {
    fecha: f.fecha,
    tipo: f.tipo,
    categoria: limpiar(f.categoria),
    monto: parseMonto(f.monto) ?? 0,
    medio_pago: f.medio_pago,
    descripcion: limpiar(f.descripcion) || null,
    // Los datos de recepción solo aplican a ingresos (la base también lo exige).
    turno_recepcion: ingreso && f.turno_recepcion ? f.turno_recepcion : null,
    recepcionista: ingreso ? limpiar(f.recepcionista) || null : null,
    cantidad_turnos: ingreso && typeof cant === 'number' ? cant : null,
  };
}

// ---- Cierre de turno de recepción (la fila de "Ingresos" de la planilla) ----

export interface CierreForm {
  fecha: string;
  turno: TurnoRecepcion | '';
  recepcionista: string;
  efectivo: string;
  tarjeta: string;
  cantidad: string;
  descripcion: string;
}

export const cierreVacio = (fecha: string): CierreForm => ({
  fecha,
  turno: '',
  recepcionista: '',
  efectivo: '',
  tarjeta: '',
  cantidad: '',
  descripcion: '',
});

const montoOpcional = (raw: string): number | null | 'invalido' => {
  if (!raw.trim()) return null;
  const n = parseMonto(raw);
  return n === null || n < 0 || n > MONTO_MAXIMO ? 'invalido' : n;
};

export function validarCierre(f: CierreForm): Errores<keyof CierreForm> {
  const e: Errores<keyof CierreForm> = {};
  if (!parseISODate(f.fecha)) e.fecha = 'Elegí una fecha válida.';
  if (!f.turno) e.turno = 'Elegí el turno de recepción.';
  if (limpiar(f.recepcionista).length > 40) e.recepcionista = 'Máximo 40 caracteres.';
  const ef = montoOpcional(f.efectivo);
  const ta = montoOpcional(f.tarjeta);
  if (ef === 'invalido') e.efectivo = 'Monto inválido (ej. 237.500).';
  if (ta === 'invalido') e.tarjeta = 'Monto inválido (ej. 54.500).';
  if (ef !== 'invalido' && ta !== 'invalido' && !(ef ?? 0) && !(ta ?? 0)) e.efectivo = 'Cargá el efectivo, la tarjeta o ambos.';
  if (parseCantidad(f.cantidad) === 'invalida') e.cantidad = 'Número entero (ej. 12).';
  if (f.descripcion.trim().length > 280) e.descripcion = 'Máximo 280 caracteres.';
  return e;
}

/**
 * Un cierre se guarda como hasta 2 movimientos (efectivo y tarjeta), así cada medio
 * se declara por separado en RolHer y concilia con su caja. La cantidad de turnos va
 * en la primera fila (para no contarla dos veces).
 */
export function filasDesdeCierre(f: CierreForm): NuevoMovimientoInterno[] {
  const base = {
    fecha: f.fecha,
    tipo: 'INGRESO' as const,
    categoria: CATEGORIA_CIERRE,
    descripcion: limpiar(f.descripcion) || null,
    turno_recepcion: f.turno || null,
    recepcionista: limpiar(f.recepcionista) || null,
  };
  const cant = parseCantidad(f.cantidad);
  const filas: NuevoMovimientoInterno[] = [];
  for (const [medio, raw] of [
    ['EFECTIVO', f.efectivo],
    ['TARJETA', f.tarjeta],
  ] as const) {
    const n = montoOpcional(raw);
    if (typeof n === 'number' && n > 0) {
      filas.push({ ...base, monto: n, medio_pago: medio, cantidad_turnos: filas.length === 0 && typeof cant === 'number' ? cant : null });
    }
  }
  return filas;
}

/** Texto por defecto al declarar: la descripción o "Turno tarde · recepcionista · 30 turnos". */
export function descripcionSugerida(m: MovimientoInterno): string {
  if (m.descripcion) return m.descripcion;
  if (!m.turno_recepcion) return '';
  return [
    `Turno ${TURNO_RECEPCION_LABEL[m.turno_recepcion].toLowerCase()}`,
    m.recepcionista,
    m.cantidad_turnos ? `${m.cantidad_turnos} turnos` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

// ---- Resumen mensual (la hoja "RESUMEN MENSUAL" de la planilla, con los cálculos corregidos) ----

export interface ResumenMes {
  ingresosPorMedio: Record<MedioPago, number>;
  ingresos: number;
  turnos: number;
  /** Días con algún ingreso cargado. */
  dias: number;
  /** Ingresos ÷ días con carga (no ÷ filas: así no se subestima). */
  promedioDiario: number;
  mejorDia: { fecha: string; monto: number } | null;
  peorDia: { fecha: string; monto: number } | null;
  porRecepcionista: { nombre: string; ingresos: number; turnos: number; cierres: number }[];
  egresosPorCategoria: { categoria: string; monto: number; retiro: boolean }[];
}

export function resumenMes(movs: readonly MovimientoInterno[]): ResumenMes {
  const porMedio: Record<MedioPago, number> = { EFECTIVO: 0, TRANSFERENCIA: 0, MERCADO_PAGO: 0, TARJETA: 0 };
  const porDia = new Map<string, number>();
  const rec = new Map<string, { nombre: string; ingresos: number; turnos: number; cierres: Set<string> }>();
  const cats = new Map<string, { categoria: string; monto: number; retiro: boolean }>();
  let turnos = 0;
  for (const m of movs) {
    if (m.tipo === 'INGRESO') {
      porMedio[m.medio_pago] = (porMedio[m.medio_pago] ?? 0) + m.monto;
      porDia.set(m.fecha, (porDia.get(m.fecha) ?? 0) + m.monto);
      turnos += m.cantidad_turnos ?? 0;
      if (m.recepcionista) {
        const k = clave(m.recepcionista);
        const r = rec.get(k) ?? { nombre: m.recepcionista, ingresos: 0, turnos: 0, cierres: new Set<string>() };
        r.ingresos += m.monto;
        r.turnos += m.cantidad_turnos ?? 0;
        r.cierres.add(`${m.fecha}|${m.turno_recepcion ?? ''}`);
        rec.set(k, r);
      }
    } else {
      const retiro = esRetiroInterno(m);
      const k = retiro ? 'retiro de socio' : clave(m.categoria);
      const c = cats.get(k) ?? { categoria: retiro ? 'Retiro de socio' : m.categoria, monto: 0, retiro };
      c.monto += m.monto;
      cats.set(k, c);
    }
  }
  const ingresos = Object.values(porMedio).reduce((a, b) => a + b, 0);
  const dias = [...porDia].filter(([, v]) => v > 0);
  const orden = [...dias].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const mejor = orden[0];
  const peor = orden[orden.length - 1];
  return {
    ingresosPorMedio: porMedio,
    ingresos,
    turnos,
    dias: dias.length,
    promedioDiario: dias.length ? ingresos / dias.length : 0,
    mejorDia: mejor ? { fecha: mejor[0], monto: mejor[1] } : null,
    peorDia: peor && orden.length > 1 ? { fecha: peor[0], monto: peor[1] } : null,
    porRecepcionista: [...rec.values()]
      .map((r) => ({ nombre: r.nombre, ingresos: r.ingresos, turnos: r.turnos, cierres: r.cierres.size }))
      .sort((a, b) => b.ingresos - a.ingresos),
    egresosPorCategoria: [...cats.values()].sort((a, b) => b.monto - a.monto),
  };
}

/** ¿Ya hay un cierre cargado para ese día y turno? (aviso para no duplicar). */
export const cierreExistente = (movs: readonly MovimientoInterno[], fecha: string, turno: TurnoRecepcion | '') =>
  Boolean(turno) && movs.some((m) => m.fecha === fecha && m.turno_recepcion === turno);

const fechaAR = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

/** Planilla del mes en CSV (Excel AR: `;` y coma decimal). */
export function cajaACsv(movs: readonly MovimientoInterno[]): string {
  const filas = [
    ['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Turno recepción', 'Recepcionista', 'Turnos', 'Medio de pago', 'Monto', 'Estado', 'Monto declarado'].join(SEP),
  ];
  for (const m of [...movs].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.created_at.localeCompare(b.created_at))) {
    filas.push(
      [
        fechaAR(m.fecha),
        m.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso',
        celdaTexto(m.categoria),
        celdaTexto(m.descripcion ?? ''),
        m.turno_recepcion ? TURNO_RECEPCION_LABEL[m.turno_recepcion] : '',
        celdaTexto(m.recepcionista ?? ''),
        m.cantidad_turnos === null ? '' : String(m.cantidad_turnos),
        MEDIO_PAGO_LABEL[m.medio_pago] ?? m.medio_pago,
        celdaNumero(m.tipo === 'INGRESO' ? m.monto : -m.monto),
        m.estado === 'DECLARADO' ? 'Declarado en RolHer' : 'Privado',
        m.monto_declarado === null ? '' : celdaNumero(m.monto_declarado),
      ].join(SEP),
    );
  }
  return '\uFEFF' + filas.join('\r\n');
}

// ---------------------------------------------------------------------------
// Turnos de mucamas
// ---------------------------------------------------------------------------

export const TURNOS = ['MANANA', 'TARDE', 'DOBLE', 'FRANCO'] as const;
export type Turno = (typeof TURNOS)[number];
/** LIBRE = casillero vacío (sin fila en la base). */
export type TurnoCelda = Turno | 'LIBRE';
export const OPCIONES_TURNO: readonly TurnoCelda[] = ['MANANA', 'TARDE', 'DOBLE', 'FRANCO', 'LIBRE'];

export const TURNO_LABEL: Record<TurnoCelda, string> = {
  MANANA: 'Mañana',
  TARDE: 'Tarde',
  DOBLE: 'Doble / Completo',
  FRANCO: 'Franco',
  LIBRE: 'Libre',
};
export const TURNO_CORTO: Record<TurnoCelda, string> = { MANANA: 'Mañana', TARDE: 'Tarde', DOBLE: 'Doble', FRANCO: 'Franco', LIBRE: '' };
export const TURNO_INICIAL: Record<TurnoCelda, string> = { MANANA: 'M', TARDE: 'T', DOBLE: 'D', FRANCO: 'F', LIBRE: '·' };

/** Colores sutiles con buen contraste (texto ≥ 4.5:1 sobre su fondo). */
export const TURNO_CLASES: Record<TurnoCelda, string> = {
  MANANA: 'bg-amber-50 text-amber-900 border-amber-200',
  TARDE: 'bg-sky-50 text-sky-900 border-sky-200',
  DOBLE: 'bg-violet-50 text-violet-900 border-violet-200',
  FRANCO: 'bg-slate-200/70 text-slate-700 border-slate-300',
  LIBRE: 'bg-white text-slate-400 border-dashed border-slate-300',
};

/** Rotación al tocar un casillero: Libre → Mañana → Tarde → Doble → Franco → Libre. */
export function siguienteTurno(t: TurnoCelda): TurnoCelda {
  const i = OPCIONES_TURNO.indexOf(t);
  return OPCIONES_TURNO[(i + 1) % OPCIONES_TURNO.length] ?? 'LIBRE';
}

export const esTurno = (v: unknown): v is Turno => typeof v === 'string' && (TURNOS as readonly string[]).includes(v);
export const esTurnoCelda = (v: unknown): v is TurnoCelda => v === 'LIBRE' || esTurno(v);

export interface Mucama {
  id: string;
  nombre: string;
  activa: boolean;
  orden: number;
  /** Lunes (0) a domingo (6). */
  semana_habitual: TurnoCelda[];
}

export interface TurnoAsignado {
  mucama_id: string;
  fecha: string;
  turno: Turno;
}

export const SEMANA_LIBRE: TurnoCelda[] = ['LIBRE', 'LIBRE', 'LIBRE', 'LIBRE', 'LIBRE', 'LIBRE', 'LIBRE'];
export const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;
export const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
export const DIAS_INICIAL = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;

/** Lunes de la semana de `iso` (las semanas van de lunes a domingo). */
export function lunesDe(iso: string): string {
  const d = parseISODate(iso) ?? new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}

export const diasDeSemana = (lunes: string): string[] => Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "21 al 27 de dic 2026" / "28 de dic al 3 de ene 2027". */
export function etiquetaSemana(lunes: string): string {
  const dom = sumarDias(lunes, 6);
  const [d1, m1] = [Number(lunes.slice(8, 10)), Number(lunes.slice(5, 7))];
  const [d2, m2, y2] = [Number(dom.slice(8, 10)), Number(dom.slice(5, 7)), dom.slice(0, 4)];
  return m1 === m2 ? `${d1} al ${d2} de ${MESES[m2 - 1]} ${y2}` : `${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]} ${y2}`;
}

/** Mapa "mucamaId|fecha" → turno. */
export const claveTurno = (mucamaId: string, fecha: string) => `${mucamaId}|${fecha}`;
export function mapaTurnos(turnos: readonly TurnoAsignado[]): Map<string, Turno> {
  return new Map(turnos.map((t) => [claveTurno(t.mucama_id, t.fecha), t.turno]));
}

/** Mucamas a mostrar en la semana: activas + archivadas que tengan turnos cargados ahí. */
export function mucamasDeSemana(mucamas: readonly Mucama[], turnos: readonly TurnoAsignado[], dias: readonly string[]): Mucama[] {
  const conTurno = new Set(turnos.filter((t) => dias.includes(t.fecha)).map((t) => t.mucama_id));
  return mucamas
    .filter((m) => m.activa || conTurno.has(m.id))
    .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Turnos que faltan para completar la semana (solo casilleros vacíos: nunca pisa lo cargado).
 * `origen` da el turno propuesto para cada mucama y día (patrón habitual o semana anterior).
 */
export function completarVacios(
  mucamas: readonly Mucama[],
  dias: readonly string[],
  actuales: Map<string, Turno>,
  origen: (m: Mucama, indiceDia: number) => TurnoCelda,
): TurnoAsignado[] {
  const nuevos: TurnoAsignado[] = [];
  for (const m of mucamas) {
    dias.forEach((fecha, i) => {
      if (actuales.has(claveTurno(m.id, fecha))) return;
      const t = origen(m, i);
      if (esTurno(t)) nuevos.push({ mucama_id: m.id, fecha, turno: t });
    });
  }
  return nuevos;
}

export type ModoWhatsapp = 'DIA' | 'MUCAMA';

/** Texto limpio para pegar en el grupo de WhatsApp (*negrita* de WhatsApp, sin emojis). */
export function textoWhatsapp(lunes: string, mucamas: readonly Mucama[], turnos: Map<string, Turno>, modo: ModoWhatsapp): string {
  const dias = diasDeSemana(lunes);
  const lineas = [`*${NOMBRE_HOTEL} · Turnos de mucamas*`, `Semana del lunes ${ddmm(dias[0]!)} al domingo ${ddmm(dias[6]!)}`];

  if (modo === 'DIA') {
    dias.forEach((fecha, i) => {
      lineas.push('', `*${DIAS_LARGOS[i]} ${ddmm(fecha)}*`);
      let alguno = false;
      for (const t of TURNOS) {
        const nombres = mucamas.filter((m) => turnos.get(claveTurno(m.id, fecha)) === t).map((m) => m.nombre);
        if (nombres.length) {
          lineas.push(`${TURNO_CORTO[t]}: ${nombres.join(', ')}`);
          alguno = true;
        }
      }
      if (!alguno) lineas.push('Sin turnos asignados');
    });
  } else {
    for (const m of mucamas) {
      lineas.push('', `*${m.nombre}*`);
      dias.forEach((fecha, i) => {
        const t = turnos.get(claveTurno(m.id, fecha));
        lineas.push(`${DIAS_CORTOS[i]} ${ddmm(fecha)}: ${t ? TURNO_CORTO[t] : '-'}`);
      });
    }
    if (!mucamas.length) lineas.push('', 'Sin mucamas cargadas');
  }
  return lineas.join('\n');
}

/** Resumen de un día: "Mañana 2 · Tarde 1 · Franco 1". */
export function resumenDia(mucamas: readonly Mucama[], turnos: Map<string, Turno>, fecha: string): string {
  const partes: string[] = [];
  for (const t of TURNOS) {
    const n = mucamas.filter((m) => turnos.get(claveTurno(m.id, fecha)) === t).length;
    if (n) partes.push(`${TURNO_CORTO[t]} ${n}`);
  }
  return partes.join(' · ') || 'Sin asignar';
}

export function validarNombreMucama(raw: string, existentes: readonly Mucama[], idPropio?: string): string | null {
  const n = limpiar(raw);
  if (n.length < 2) return 'Escribí el nombre (mínimo 2 letras).';
  if (n.length > 40) return 'Máximo 40 caracteres.';
  if (existentes.some((m) => m.id !== idPropio && m.nombre.toLowerCase() === n.toLowerCase())) return 'Ya hay una mucama con ese nombre.';
  return null;
}

export const normalizarNombreMucama = (raw: string) => limpiar(raw);
