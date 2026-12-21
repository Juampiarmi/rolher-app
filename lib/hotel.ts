/**
 * Módulo interno privado del hotel (GEA Suites). Lógica pura: sin Supabase ni React.
 * Los datos viven en tablas propias con RLS (solo `hotel_admin`) y solo pasan a
 * `movimientos` (unidad HOTEL) cuando se declaran explícitamente.
 */
import { parseISODate } from './format';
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

// ---- Saldo por canal (para cuadrar el cajón contra la cuenta) -----------------

/** Medios que no son plata física: plataforma / Mercado Pago, transferencia y tarjeta. */
export const MEDIOS_DIGITALES: readonly MedioPago[] = ['MERCADO_PAGO', 'TRANSFERENCIA', 'TARJETA'];

export interface SaldoCanal {
  ingresos: number;
  egresos: number;
  saldo: number;
}

export interface SaldoPorCanal {
  /** Plata física en el cajón: ingresos en efectivo − egresos en efectivo. */
  efectivo: SaldoCanal;
  /** Plataforma / MP + transferencia + tarjeta: ingresos − egresos por esos medios. */
  digital: SaldoCanal;
  total: number;
  porMedio: Record<MedioPago, SaldoCanal>;
}

const canalVacio = (): SaldoCanal => ({ ingresos: 0, egresos: 0, saldo: 0 });

export function saldoPorCanal(movs: readonly MovimientoInterno[]): SaldoPorCanal {
  const porMedio = { EFECTIVO: canalVacio(), TRANSFERENCIA: canalVacio(), MERCADO_PAGO: canalVacio(), TARJETA: canalVacio() } satisfies Record<MedioPago, SaldoCanal>;
  for (const m of movs) {
    const c = porMedio[m.medio_pago] ?? porMedio.EFECTIVO;
    if (m.tipo === 'INGRESO') c.ingresos += m.monto;
    else c.egresos += m.monto;
  }
  const digital = canalVacio();
  for (const medio of MEDIOS_DIGITALES) {
    const c = porMedio[medio];
    c.saldo = c.ingresos - c.egresos;
    digital.ingresos += c.ingresos;
    digital.egresos += c.egresos;
  }
  porMedio.EFECTIVO.saldo = porMedio.EFECTIVO.ingresos - porMedio.EFECTIVO.egresos;
  digital.saldo = digital.ingresos - digital.egresos;
  return { efectivo: { ...porMedio.EFECTIVO }, digital, total: porMedio.EFECTIVO.saldo + digital.saldo, porMedio };
}

// ---- Vista por tipo (Todos / Ingresos / Egresos) ------------------------------

export type VistaTipo = 'TODOS' | 'INGRESO' | 'EGRESO';

/** Subtotal de la vista activa: ingresos, egresos o el saldo (ingresos − egresos). */
export function subtotalVista(movs: readonly MovimientoInterno[], vista: VistaTipo): { cantidad: number; monto: number } {
  let cantidad = 0;
  let monto = 0;
  for (const m of movs) {
    if (vista !== 'TODOS' && m.tipo !== vista) continue;
    cantidad++;
    monto += vista === 'TODOS' && m.tipo === 'EGRESO' ? -m.monto : m.monto;
  }
  return { cantidad, monto };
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

export const MSG_CANTIDAD_OBLIGATORIA = 'Ingresá la cantidad de turnos para guardar (0 si no hubo).';

/**
 * `cantidadEnOtraFila`: la cantidad de turnos de ese cierre ya está en su otra fila (la de efectivo);
 * entonces no se exige acá, para no contarla dos veces en el resumen.
 */
export function validarMovimientoInterno(
  f: MovimientoInternoForm,
  opts: { cantidadEnOtraFila?: boolean } = {},
): Errores<keyof MovimientoInternoForm> {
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
    const cant = parseCantidad(f.cantidad_turnos);
    if (cant === 'invalida') e.cantidad_turnos = 'Número entero, 0 o más (ej. 12).';
    // En una fila de cierre de recepción la cantidad de turnos es obligatoria.
    else if (cant === null && f.turno_recepcion && !opts.cantidadEnOtraFila) e.cantidad_turnos = MSG_CANTIDAD_OBLIGATORIA;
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

// ---- Orden y agrupación de la lista de un día ----

const ORDEN_TURNO: Record<TurnoRecepcion, number> = { MANANA: 0, TARDE: 1, NOCHE: 2 };
/** Dentro de un cierre: primero el efectivo, después lo digital. */
const ORDEN_MEDIO: Record<MedioPago, number> = { EFECTIVO: 0, TARJETA: 1, MERCADO_PAGO: 2, TRANSFERENCIA: 3 };

export type BloqueDia =
  | {
      tipo: 'cierre';
      clave: string;
      turno: TurnoRecepcion;
      recepcionista: string | null;
      cantidadTurnos: number | null;
      total: number;
      /** Efectivo primero, después tarjeta / Mercado Pago / transferencia. */
      filas: MovimientoInterno[];
    }
  | { tipo: 'suelto'; clave: string; mov: MovimientoInterno };

const porCarga = (a: MovimientoInterno, b: MovimientoInterno) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/**
 * Ordena los movimientos de UN día para mostrarlos (no cambia nada en la base):
 * 1. Cierres de recepción agrupados por turno + recepcionista, en orden Mañana → Tarde → Noche.
 * 2. Otros ingresos (sin turno), por hora de carga.
 * 3. Egresos, por hora de carga.
 */
export function bloquesDelDia(lista: readonly MovimientoInterno[]): BloqueDia[] {
  const cierres = new Map<string, MovimientoInterno[]>();
  const otros: MovimientoInterno[] = [];
  const egresos: MovimientoInterno[] = [];
  for (const m of lista) {
    if (m.tipo === 'EGRESO') egresos.push(m);
    else if (m.turno_recepcion) {
      const clave = claveCierre(m.fecha, m.turno_recepcion, m.recepcionista);
      const g = cierres.get(clave);
      if (g) g.push(m);
      else cierres.set(clave, [m]);
    } else otros.push(m);
  }

  const bloquesCierre = [...cierres].map(([clave, filas]): { b: BloqueDia; turno: TurnoRecepcion; orden: string } => {
    filas.sort((a, b) => ORDEN_MEDIO[a.medio_pago] - ORDEN_MEDIO[b.medio_pago] || porCarga(a, b));
    const cantidades = filas.map((f) => f.cantidad_turnos).filter((c): c is number => c !== null);
    const primera = filas[0]!;
    const turno = primera.turno_recepcion!;
    const b: BloqueDia = {
      tipo: 'cierre',
      clave,
      turno,
      recepcionista: filas.find((f) => f.recepcionista)?.recepcionista ?? null,
      // La cantidad va en una sola fila del cierre; si quedó en ambas, no se suma dos veces.
      cantidadTurnos: cantidades.length ? Math.max(...cantidades) : null,
      total: filas.reduce((a, f) => a + f.monto, 0),
      filas,
    };
    return { b, turno, orden: [...filas].sort(porCarga)[0]!.created_at };
  });
  bloquesCierre.sort((a, b) => ORDEN_TURNO[a.turno] - ORDEN_TURNO[b.turno] || a.orden.localeCompare(b.orden));

  return [
    ...bloquesCierre.map((x) => x.b),
    ...[...otros.sort(porCarga), ...egresos.sort(porCarga)].map((mov): BloqueDia => ({ tipo: 'suelto', clave: mov.id, mov })),
  ];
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
  const cant = parseCantidad(f.cantidad);
  if (cant === 'invalida') e.cantidad = 'Número entero, 0 o más (ej. 12).';
  else if (cant === null) e.cantidad = MSG_CANTIDAD_OBLIGATORIA;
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

// ---- Atajos de carga y arqueo ----

/** Turno de recepción en curso según la hora (Mañana 07–15, Tarde 15–23, Noche 23–07). */
export function turnoPorHora(hora: number): TurnoRecepcion {
  if (hora >= 7 && hora < 15) return 'MANANA';
  if (hora >= 15 && hora < 23) return 'TARDE';
  return 'NOCHE';
}

/**
 * Recepcionistas que más cierres cargaron (un cierre = fecha + turno, aunque tenga 2 filas),
 * para ofrecerlos como atajos. Se agrupan sin distinguir mayúsculas ni espacios.
 */
export function recepcionistasFrecuentes(movs: readonly MovimientoInterno[], max = 6): string[] {
  const conteo = new Map<string, { nombre: string; cierres: Set<string>; ultimo: string }>();
  for (const m of movs) {
    if (m.tipo !== 'INGRESO' || !m.recepcionista) continue;
    const nombre = limpiar(m.recepcionista);
    if (!nombre) continue;
    const k = nombre.toLowerCase();
    const c = conteo.get(k) ?? { nombre, cierres: new Set<string>(), ultimo: '' };
    c.cierres.add(`${m.fecha}|${m.turno_recepcion ?? m.id}`);
    if (m.fecha > c.ultimo) c.ultimo = m.fecha;
    conteo.set(k, c);
  }
  return [...conteo.values()]
    .sort((a, b) => b.cierres.size - a.cierres.size || b.ultimo.localeCompare(a.ultimo) || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, max)
    .map((c) => c.nombre);
}

export type EstadoArqueo = 'CUADRA' | 'SOBRA' | 'FALTA';

/** Compara el efectivo contado con el registrado. Diferencias menores a $1 se consideran cuadradas. */
export function arqueoCaja(contado: number, registrado: number): { diferencia: number; estado: EstadoArqueo } {
  const diferencia = Math.round((contado - registrado) * 100) / 100;
  return { diferencia, estado: Math.abs(diferencia) < 1 ? 'CUADRA' : diferencia > 0 ? 'SOBRA' : 'FALTA' };
}

/** Billetes en circulación (ARS) para contar la caja por denominación. */
export const BILLETES_ARS = [20000, 10000, 2000, 1000, 500, 200, 100] as const;

/** Privados de un día, en el mismo orden en que se muestran (cierres por turno, efectivo primero). */
export function privadosDelDia(lista: readonly MovimientoInterno[]): MovimientoInterno[] {
  return bloquesDelDia(lista)
    .flatMap((b) => (b.tipo === 'cierre' ? b.filas : [b.mov]))
    .filter((m) => m.estado === 'PRIVADO');
}

// ---- Novedades / pendientes de recepción (migración 008) ----

export interface Novedad {
  id: string;
  fecha: string;
  turno_recepcion: TurnoRecepcion;
  recepcionista: string;
  texto: string;
  pendiente: boolean;
  resuelta_at: string | null;
  created_at: string;
}

/** Clave de un cierre: fecha + turno + recepcionista (sin mayúsculas ni espacios de más). Igual que en la base. */
export const claveCierre = (fecha: string, turno: TurnoRecepcion, recepcionista: string | null | undefined) =>
  `${fecha}|${turno}|${limpiar(recepcionista ?? '').toLowerCase()}`;

export const claveNovedad = (n: Pick<Novedad, 'fecha' | 'turno_recepcion' | 'recepcionista'>) => claveCierre(n.fecha, n.turno_recepcion, n.recepcionista);

export const novedadActiva = (n: Novedad) => n.pendiente && !n.resuelta_at;

export const NOVEDAD_MAX = 280;

/** Texto normalizado para buscar: sin tildes, sin mayúsculas, espacios simples. */
export const normalizarBusqueda = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * ¿El movimiento coincide con la búsqueda? Busca en categoría, descripción, recepcionista,
 * medio de pago, turno y en la novedad de su cierre. Cada palabra tiene que aparecer.
 */
export function coincideBusqueda(m: MovimientoInterno, consulta: string, novedad?: string): boolean {
  const palabras = normalizarBusqueda(consulta).split(' ').filter(Boolean);
  if (!palabras.length) return true;
  const texto = normalizarBusqueda(
    [
      m.categoria,
      m.descripcion,
      m.recepcionista,
      MEDIO_PAGO_LABEL[m.medio_pago],
      m.turno_recepcion ? TURNO_RECEPCION_LABEL[m.turno_recepcion] : null,
      novedad,
    ]
      .filter(Boolean)
      .join(' '),
  );
  return palabras.every((p) => texto.includes(p));
}
