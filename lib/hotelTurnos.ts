/**
 * Turnos de mucamas del hotel (GEA Suites). Lógica pura: sin Supabase ni React.
 *
 * Sigue el cuadro operativo del hotel: cuatro turnos por día (Mañana 07–15,
 * Tarde 15–23, Tarde-noche 17–01 y Noche 23–07), titulares que rotan de turno
 * semana a semana con un franco entre lunes y jueves, una franquera que cubre
 * esos francos y refuerzos en los días de más movimiento (viernes y sábado).
 */
import { NOMBRE_HOTEL } from './hotel';
import { parseISODate, sumarDias, toISODate } from './format';

// ---- Catálogo de turnos -----------------------------------------------------

export const TURNOS = ['MANANA', 'TARDE', 'TARDE_NOCHE', 'NOCHE', 'DOBLE', 'FRANCO'] as const;
export type Turno = (typeof TURNOS)[number];
/** LIBRE = casillero vacío (sin fila en la base). */
export type TurnoCelda = Turno | 'LIBRE';

/** Los 4 turnos del cuadro operativo, en el orden de la planilla. */
export const TURNOS_OPERATIVOS = ['MANANA', 'TARDE', 'TARDE_NOCHE', 'NOCHE'] as const;
export type TurnoOperativo = (typeof TURNOS_OPERATIVOS)[number];

export const OPCIONES_TURNO: readonly TurnoCelda[] = ['MANANA', 'TARDE', 'TARDE_NOCHE', 'NOCHE', 'DOBLE', 'FRANCO', 'LIBRE'];

export const TURNO_HORARIO: Record<Turno, string> = {
  MANANA: '07 a 15',
  TARDE: '15 a 23',
  TARDE_NOCHE: '17 a 01',
  NOCHE: '23 a 07',
  DOBLE: '07 a 23',
  FRANCO: '',
};
export const TURNO_LABEL: Record<TurnoCelda, string> = {
  MANANA: 'Mañana',
  TARDE: 'Tarde',
  TARDE_NOCHE: 'Tarde-noche',
  NOCHE: 'Noche',
  DOBLE: 'Doble / Completo',
  FRANCO: 'Franco',
  LIBRE: 'Libre',
};
export const TURNO_CORTO: Record<TurnoCelda, string> = {
  MANANA: 'Mañana',
  TARDE: 'Tarde',
  TARDE_NOCHE: 'Tarde-noche',
  NOCHE: 'Noche',
  DOBLE: 'Doble',
  FRANCO: 'Franco',
  LIBRE: '',
};
export const TURNO_INICIAL: Record<TurnoCelda, string> = {
  MANANA: 'M',
  TARDE: 'T',
  TARDE_NOCHE: 'TN',
  NOCHE: 'N',
  DOBLE: 'D',
  FRANCO: 'F',
  LIBRE: '·',
};

/** "Tarde (15 a 23)" / "Franco". */
export const conHorario = (t: Turno) => (TURNO_HORARIO[t] ? `${TURNO_CORTO[t]} (${TURNO_HORARIO[t]})` : TURNO_CORTO[t]);

/** Colores sutiles con buen contraste (texto ≥ 4.5:1 sobre su fondo). Siempre van con texto. */
export const TURNO_CLASES: Record<TurnoCelda, string> = {
  MANANA: 'bg-amber-50 text-amber-900 border-amber-200',
  TARDE: 'bg-sky-50 text-sky-900 border-sky-200',
  TARDE_NOCHE: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  NOCHE: 'bg-indigo-50 text-indigo-900 border-indigo-200',
  DOBLE: 'bg-violet-50 text-violet-900 border-violet-200',
  FRANCO: 'bg-slate-200/70 text-slate-700 border-slate-300',
  LIBRE: 'bg-white text-slate-400 border-dashed border-slate-300',
};
export const CLASE_AUSENTE = 'bg-rose-50 text-rose-800 border-rose-300';

export const esTurno = (v: unknown): v is Turno => typeof v === 'string' && (TURNOS as readonly string[]).includes(v);
export const esTurnoCelda = (v: unknown): v is TurnoCelda => v === 'LIBRE' || esTurno(v);
export const esTurnoOperativo = (v: unknown): v is TurnoOperativo =>
  typeof v === 'string' && (TURNOS_OPERATIVOS as readonly string[]).includes(v);

// ---- Estados, plantel y modelo -------------------------------------------------

export type EstadoTurno = 'ASIGNADO' | 'AUSENTE' | 'SUSPENDIDA';
export type MotivoAusencia = Exclude<EstadoTurno, 'ASIGNADO'>;
export const ESTADO_LABEL: Record<EstadoTurno, string> = { ASIGNADO: 'Asignado', AUSENTE: 'Ausente', SUSPENDIDA: 'Suspendida' };
export const esEstadoTurno = (v: unknown): v is EstadoTurno => v === 'ASIGNADO' || v === 'AUSENTE' || v === 'SUSPENDIDA';

/** FIJO = plantel estable; REFUERZO = mucamas eventuales para días de más trabajo. */
export type Plantel = 'FIJO' | 'REFUERZO';
export const PLANTEL_LABEL: Record<Plantel, string> = { FIJO: 'Plantel fijo', REFUERZO: 'Refuerzos' };

export interface Mucama {
  id: string;
  nombre: string;
  activa: boolean;
  orden: number;
  plantel: Plantel;
  /** Lunes (0) a domingo (6). */
  semana_habitual: TurnoCelda[];
}

export interface TurnoAsignado {
  mucama_id: string;
  fecha: string;
  turno: Turno;
  /** Turno extra en un día de refuerzo (se muestra aparte del plantel fijo). */
  refuerzo: boolean;
  estado: EstadoTurno;
  /** Si cubre el turno de otra mucama ausente o suspendida. */
  reemplaza_a: string | null;
}

/** Día que lleva refuerzo: en qué turno y cuántas personas extra. */
export interface DiaRefuerzo {
  fecha: string;
  turno: TurnoOperativo;
  cupos: number;
}

export const asignado = (
  mucama_id: string,
  fecha: string,
  turno: Turno,
  extra: Partial<Pick<TurnoAsignado, 'refuerzo' | 'estado' | 'reemplaza_a'>> = {},
): TurnoAsignado => ({ mucama_id, fecha, turno, refuerzo: false, estado: 'ASIGNADO', reemplaza_a: null, ...extra });

/** ¿Esa fila es alguien trabajando ese día? (no franco, no ausente). */
export const trabaja = (t: TurnoAsignado | undefined): t is TurnoAsignado => !!t && t.turno !== 'FRANCO' && t.estado === 'ASIGNADO';

// ---- Semana -----------------------------------------------------------------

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

export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "21 al 27 de dic 2026" / "28 de dic al 3 de ene 2027". */
export function etiquetaSemana(lunes: string): string {
  const dom = sumarDias(lunes, 6);
  const [d1, m1] = [Number(lunes.slice(8, 10)), Number(lunes.slice(5, 7))];
  const [d2, m2, y2] = [Number(dom.slice(8, 10)), Number(dom.slice(5, 7)), dom.slice(0, 4)];
  return m1 === m2 ? `${d1} al ${d2} de ${MESES[m2 - 1]} ${y2}` : `${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]} ${y2}`;
}

/** Turnos que el cuadro necesita cubrir cada día (el domingo no hay turno de 15 a 23). */
export const turnosRequeridos = (indiceDia: number): TurnoOperativo[] =>
  indiceDia === 6 ? ['MANANA', 'TARDE_NOCHE', 'NOCHE'] : [...TURNOS_OPERATIVOS];

// ---- Grilla -----------------------------------------------------------------

/** Mapa "mucamaId|fecha" → turno. */
export const claveTurno = (mucamaId: string, fecha: string) => `${mucamaId}|${fecha}`;
export function mapaTurnos(turnos: readonly TurnoAsignado[]): Map<string, TurnoAsignado> {
  return new Map(turnos.map((t) => [claveTurno(t.mucama_id, t.fecha), t]));
}

const ordenMucamas = (a: Mucama, b: Mucama) =>
  (a.plantel === b.plantel ? 0 : a.plantel === 'FIJO' ? -1 : 1) || a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es');

/** Mucamas a mostrar en la semana: activas + archivadas con turnos ahí. Primero el plantel fijo. */
export function mucamasDeSemana(mucamas: readonly Mucama[], turnos: readonly TurnoAsignado[], dias: readonly string[]): Mucama[] {
  const conTurno = new Set(turnos.filter((t) => dias.includes(t.fecha)).map((t) => t.mucama_id));
  return mucamas.filter((m) => m.activa || conTurno.has(m.id)).sort(ordenMucamas);
}

export function porPlantel(lista: readonly Mucama[]): Record<Plantel, Mucama[]> {
  return { FIJO: lista.filter((m) => m.plantel === 'FIJO'), REFUERZO: lista.filter((m) => m.plantel === 'REFUERZO') };
}

/** Quién cubre a una mucama ausente ese día (la fila que la reemplaza). */
export function reemplazoDe(turnos: Iterable<TurnoAsignado>, mucamaId: string, fecha: string): TurnoAsignado | undefined {
  for (const t of turnos) if (t.fecha === fecha && t.reemplaza_a === mucamaId) return t;
  return undefined;
}

// ---- Cobertura de un día ------------------------------------------------------

export interface LineaTurno {
  turno: Turno;
  refuerzo: boolean;
  personas: { nombre: string; reemplazaA: string | null }[];
  /** Ausentes / suspendidas de este turno que nadie cubre. */
  sinCubrir: { nombre: string; estado: MotivoAusencia }[];
}

export interface CoberturaDia {
  lineas: LineaTurno[];
  /** Turnos del cuadro sin nadie trabajando. */
  faltan: TurnoOperativo[];
  refuerzo: { turno: TurnoOperativo; cupos: number; cubiertos: number } | null;
  francos: string[];
  ausentes: { nombre: string; estado: MotivoAusencia; turno: Turno; reemplazo: string | null }[];
}

export function coberturaDia(
  fecha: string,
  indiceDia: number,
  mucamas: readonly Mucama[],
  mapa: Map<string, TurnoAsignado>,
  diaRefuerzo?: DiaRefuerzo | null,
): CoberturaDia {
  const nombre = new Map(mucamas.map((m) => [m.id, m.nombre]));
  const delDia = mucamas.map((m) => mapa.get(claveTurno(m.id, fecha))).filter((t): t is TurnoAsignado => !!t);
  const lineas = new Map<string, LineaTurno>();
  const linea = (turno: Turno, refuerzo: boolean) => {
    const k = `${refuerzo ? 'R' : 'B'}|${turno}`;
    let l = lineas.get(k);
    if (!l) lineas.set(k, (l = { turno, refuerzo, personas: [], sinCubrir: [] }));
    return l;
  };
  const francos: string[] = [];
  const ausentes: CoberturaDia['ausentes'] = [];

  for (const t of delDia) {
    const n = nombre.get(t.mucama_id) ?? 'Sin nombre';
    if (t.turno === 'FRANCO') {
      francos.push(n);
    } else if (t.estado !== 'ASIGNADO') {
      const r = reemplazoDe(delDia, t.mucama_id, fecha);
      ausentes.push({ nombre: n, estado: t.estado, turno: t.turno, reemplazo: r ? (nombre.get(r.mucama_id) ?? null) : null });
      if (!r) linea(t.turno, t.refuerzo).sinCubrir.push({ nombre: n, estado: t.estado });
    } else {
      linea(t.turno, t.refuerzo).personas.push({
        nombre: n,
        reemplazaA: t.reemplaza_a ? (nombre.get(t.reemplaza_a) ?? 'otra mucama') : null,
      });
    }
  }

  const orden = (l: LineaTurno) => (l.refuerzo ? 10 : 0) + TURNOS.indexOf(l.turno);
  const lista = [...lineas.values()].sort((a, b) => orden(a) - orden(b));
  const cubierto = (r: TurnoOperativo) =>
    lista.some((l) => l.personas.length > 0 && (l.turno === r || (l.turno === 'DOBLE' && (r === 'MANANA' || r === 'TARDE'))));
  const enRefuerzo = lista.filter((l) => l.refuerzo).reduce((s, l) => s + l.personas.length, 0);

  return {
    lineas: lista,
    faltan: turnosRequeridos(indiceDia).filter((r) => !cubierto(r)),
    refuerzo: diaRefuerzo ? { turno: diaRefuerzo.turno, cupos: diaRefuerzo.cupos, cubiertos: enRefuerzo } : null,
    francos,
    ausentes,
  };
}

/** Texto corto para la fila de cobertura de la grilla. */
export function resumenCobertura(c: CoberturaDia): { texto: string; alerta: boolean } {
  const partes: string[] = [];
  let alerta = false;
  if (c.faltan.length) {
    partes.push(`Falta: ${c.faltan.map((t) => TURNO_CORTO[t]).join(', ')}`);
    alerta = true;
  } else {
    partes.push('Cuadro completo');
  }
  const sinCubrir = c.ausentes.filter((a) => !a.reemplazo).length;
  if (sinCubrir) {
    partes.push(`${sinCubrir} ${sinCubrir === 1 ? 'ausencia sin cubrir' : 'ausencias sin cubrir'}`);
    alerta = true;
  }
  if (c.refuerzo) {
    partes.push(`Refuerzo ${c.refuerzo.cubiertos}/${c.refuerzo.cupos}`);
    if (c.refuerzo.cubiertos < c.refuerzo.cupos) alerta = true;
  }
  return { texto: partes.join(' · '), alerta };
}

// ---- Reemplazos -------------------------------------------------------------

export interface OpcionReemplazo {
  mucama: Mucama;
  disponible: boolean;
  detalle: string;
}

/** Candidatas para cubrir un turno: primero las libres, después las de franco; las que ya trabajan, deshabilitadas. */
export function opcionesReemplazo(mucamas: readonly Mucama[], mapa: Map<string, TurnoAsignado>, fecha: string, excluirId: string): OpcionReemplazo[] {
  const peso = (o: OpcionReemplazo) => (o.disponible ? 0 : 10) + (o.detalle === 'Libre' ? 0 : 1);
  return mucamas
    .filter((m) => m.activa && m.id !== excluirId)
    .map((m): OpcionReemplazo => {
      const t = mapa.get(claveTurno(m.id, fecha));
      if (!t) return { mucama: m, disponible: true, detalle: 'Libre' };
      if (t.turno === 'FRANCO') return { mucama: m, disponible: true, detalle: 'Franco ese día' };
      if (t.estado !== 'ASIGNADO') return { mucama: m, disponible: false, detalle: ESTADO_LABEL[t.estado] };
      return { mucama: m, disponible: false, detalle: `Trabaja ${TURNO_CORTO[t.turno].toLowerCase()}` };
    })
    .sort((a, b) => peso(a) - peso(b) || ordenMucamas(a.mucama, b.mucama));
}

// ---- Completar casilleros vacíos ------------------------------------------------

/**
 * Turnos que faltan para completar la semana (solo casilleros vacíos: nunca pisa lo cargado).
 * `origen` da el turno propuesto para cada mucama y día (patrón habitual o semana anterior).
 */
export function completarVacios(
  mucamas: readonly Mucama[],
  dias: readonly string[],
  actuales: Map<string, TurnoAsignado>,
  origen: (m: Mucama, indiceDia: number) => TurnoCelda | { turno: Turno; refuerzo: boolean } | undefined,
): TurnoAsignado[] {
  const nuevos: TurnoAsignado[] = [];
  for (const m of mucamas) {
    dias.forEach((fecha, i) => {
      if (actuales.has(claveTurno(m.id, fecha))) return;
      const o = origen(m, i);
      if (!o || o === 'LIBRE') return;
      const { turno, refuerzo } = typeof o === 'string' ? { turno: o, refuerzo: false } : o;
      nuevos.push(asignado(m.id, fecha, turno, { refuerzo: refuerzo && turno !== 'FRANCO' }));
    });
  }
  return nuevos;
}

/** Para copiar una semana: el turno "base" de cada fila (los reemplazos no se copian, las ausencias vuelven a su turno). */
export function turnoBase(t: TurnoAsignado | undefined): { turno: Turno; refuerzo: boolean } | undefined {
  if (!t || t.reemplaza_a) return undefined;
  return { turno: t.turno, refuerzo: t.refuerzo };
}

// ---- Generador de semana --------------------------------------------------------

/** Con menos de 4 titulares se cubren primero estos turnos. */
const PRIORIDAD: TurnoOperativo[] = ['MANANA', 'NOCHE', 'TARDE_NOCHE', 'TARDE'];
export type Puesto = TurnoOperativo | 'FRANQUERA';
export const PUESTO_LABEL = (p: Puesto) => (p === 'FRANQUERA' ? 'Franquera (cubre francos y refuerzos)' : conHorario(p));

/** Turno principal de una mucama en una semana: el que más repitió (3 o más días), o franquera si cubrió turnos sueltos. */
export function puestoPrevio(mucamaId: string, previa: readonly TurnoAsignado[]): Puesto | null {
  const propias = previa.filter((t) => t.mucama_id === mucamaId && !t.reemplaza_a);
  const base = propias.filter((t) => !t.refuerzo && esTurnoOperativo(t.turno));
  if (!base.length) return propias.some((t) => t.turno !== 'FRANCO') ? 'FRANQUERA' : null;
  const cuenta = new Map<TurnoOperativo, number>();
  for (const t of base) cuenta.set(t.turno as TurnoOperativo, (cuenta.get(t.turno as TurnoOperativo) ?? 0) + 1);
  let mejor: TurnoOperativo | null = null;
  for (const t of TURNOS_OPERATIVOS) if ((cuenta.get(t) ?? 0) > (mejor ? (cuenta.get(mejor) ?? 0) : 0)) mejor = t;
  return mejor && (cuenta.get(mejor) ?? 0) >= 3 ? mejor : 'FRANQUERA';
}

/** Número de semana estable (para rotar los días de franco). */
const numeroSemana = (lunes: string) => Math.floor(Date.UTC(+lunes.slice(0, 4), +lunes.slice(5, 7) - 1, +lunes.slice(8, 10)) / (7 * 864e5));

export interface OpcionesGenerar {
  lunes: string;
  /** Plantel fijo que trabaja la semana (en el orden de la lista). */
  fijas: readonly Mucama[];
  /** Mucamas de refuerzo disponibles esa semana. */
  refuerzos: readonly Mucama[];
  diasRefuerzo: readonly DiaRefuerzo[];
  /** Turnos de la semana anterior (para rotar). */
  previa: readonly TurnoAsignado[];
}

export interface SemanaGenerada {
  turnos: TurnoAsignado[];
  refuerzos: DiaRefuerzo[];
  puestos: { mucama: Mucama; puesto: Puesto; franco: number | null }[];
  avisos: string[];
}

/**
 * Arma la semana como el cuadro operativo:
 *  - hasta 4 titulares, uno por turno (rotan: el turno siguiente al de la semana anterior);
 *  - cada titular tiene un franco entre lunes y jueves (escalonados, cambian de semana a semana);
 *  - el domingo no hay turno de 15 a 23: quien lo tiene pasa al de 17 a 01;
 *  - el resto del plantel fijo son franqueras: cubren los francos y después los refuerzos;
 *  - los refuerzos que falten los toman las mucamas de refuerzo elegidas.
 */
export function generarSemana(o: OpcionesGenerar): SemanaGenerada {
  const dias = diasDeSemana(o.lunes);
  const avisos: string[] = [];
  const turnos: TurnoAsignado[] = [];
  const refuerzos = o.diasRefuerzo
    .filter((d) => dias.includes(d.fecha))
    .map((d) => ({ ...d, cupos: Math.min(5, Math.max(1, Math.round(d.cupos))) }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!o.fijas.length) return { turnos, refuerzos, puestos: [], avisos: ['Elegí al menos una mucama del plantel fijo.'] };

  // 1) Puestos de la semana y rotación.
  const n = o.fijas.length;
  const titulares = TURNOS_OPERATIVOS.filter((t) => PRIORIDAD.slice(0, Math.min(4, n)).includes(t));
  const puestos: string[] = [...titulares, ...Array.from({ length: Math.max(0, n - 4) }, (_, i) => `FRANQUERA_${i + 1}`)];
  const ordenPuesto = (p: string) => (p.startsWith('FRANQUERA') ? 4 + Number(p.split('_')[1]) : TURNOS_OPERATIVOS.indexOf(p as TurnoOperativo));
  const siguiente = (prev: Puesto) => {
    const o0 = prev === 'FRANQUERA' ? 5 : TURNOS_OPERATIVOS.indexOf(prev);
    return puestos.findIndex((p) => ordenPuesto(p) > o0) === -1 ? 0 : puestos.findIndex((p) => ordenPuesto(p) > o0);
  };
  const libres = new Set(puestos);
  const asignacion = new Map<string, string>();
  const conHistoria = o.fijas.map((m) => [m, puestoPrevio(m.id, o.previa)] as const).filter(([, p]) => p);
  for (const [m, prev] of conHistoria) {
    const inicio = siguiente(prev!);
    for (let k = 0; k < puestos.length; k++) {
      const p = puestos[(inicio + k) % puestos.length]!;
      if (libres.has(p)) {
        asignacion.set(m.id, p);
        libres.delete(p);
        break;
      }
    }
  }
  for (const m of o.fijas) {
    if (asignacion.has(m.id)) continue;
    const p = puestos.find((x) => libres.has(x))!;
    asignacion.set(m.id, p);
    libres.delete(p);
  }

  // 2) Titulares: su turno toda la semana, con un franco escalonado de lunes a jueves.
  const trabajo = new Map<string, Set<number>>(o.fijas.map((m) => [m.id, new Set<number>()]));
  const cubre = (m: Mucama, d: number, turno: Turno, extra: Partial<TurnoAsignado> = {}) => {
    turnos.push(asignado(m.id, dias[d]!, turno, extra));
    if (turno !== 'FRANCO') trabajo.get(m.id)?.add(d);
  };
  const desplazamiento = numeroSemana(o.lunes) % 4;
  const francoDe = new Map<string, number>();
  for (const m of o.fijas) {
    const p = asignacion.get(m.id)!;
    if (!esTurnoOperativo(p)) continue;
    const franco = (TURNOS_OPERATIVOS.indexOf(p) + desplazamiento) % 4;
    francoDe.set(m.id, franco);
    for (let d = 0; d < 7; d++) {
      if (d === franco) cubre(m, d, 'FRANCO');
      else cubre(m, d, d === 6 && p === 'TARDE' ? 'TARDE_NOCHE' : p);
    }
  }

  // 3) Huecos del cuadro (francos y turnos sin titular) → franqueras, la menos cargada primero.
  const franqueras = o.fijas.filter((m) => !esTurnoOperativo(asignacion.get(m.id)));
  const libreEse = (m: Mucama, d: number) => !turnos.some((t) => t.mucama_id === m.id && t.fecha === dias[d]);
  const elegir = (lista: readonly Mucama[], d: number, tope: number) =>
    [...lista]
      .filter((m) => libreEse(m, d) && (trabajo.get(m.id)?.size ?? 0) < tope)
      .sort((a, b) => (trabajo.get(a.id)?.size ?? 0) - (trabajo.get(b.id)?.size ?? 0))[0];
  for (let d = 0; d < 7; d++) {
    for (const r of turnosRequeridos(d)) {
      const cubierto = turnos.some((t) => t.fecha === dias[d] && t.turno === r && t.estado === 'ASIGNADO');
      if (cubierto) continue;
      const f = elegir(franqueras, d, 6);
      if (f) cubre(f, d, r);
      else {
        const titular = o.fijas.find((m) => francoDe.get(m.id) === d && asignacion.get(m.id) === (d === 6 && r === 'TARDE_NOCHE' ? 'TARDE' : r));
        avisos.push(`${DIAS_LARGOS[d]}: ${conHorario(r)} sin cubrir${titular ? ` (franco de ${titular.nombre})` : ''}.`);
      }
    }
  }

  // 4) Refuerzos: primero franqueras con días disponibles, después las mucamas de refuerzo.
  const trabajoRef = new Map<string, Set<number>>(o.refuerzos.map((m) => [m.id, new Set<number>()]));
  for (const dr of refuerzos) {
    const d = dias.indexOf(dr.fecha);
    let faltan = dr.cupos;
    while (faltan > 0) {
      const f = elegir(franqueras, d, 6);
      if (f) {
        cubre(f, d, dr.turno, { refuerzo: true });
      } else {
        const e = [...o.refuerzos]
          .filter((m) => libreEse(m, d))
          .sort((a, b) => (trabajoRef.get(a.id)?.size ?? 0) - (trabajoRef.get(b.id)?.size ?? 0))[0];
        if (!e) break;
        turnos.push(asignado(e.id, dr.fecha, dr.turno, { refuerzo: true }));
        trabajoRef.get(e.id)?.add(d);
      }
      faltan--;
    }
    if (faltan > 0) avisos.push(`${DIAS_LARGOS[d]}: ${faltan === 1 ? 'falta 1 refuerzo' : `faltan ${faltan} refuerzos`} de ${TURNO_CORTO[dr.turno].toLowerCase()}.`);
  }

  // 5) Franco de las franqueras: el primer día libre, empezando por el domingo.
  for (const f of franqueras) {
    const d = [6, 0, 1, 2, 3, 4, 5].find((x) => libreEse(f, x));
    if (d !== undefined) {
      cubre(f, d, 'FRANCO');
      francoDe.set(f.id, d);
    }
  }

  return {
    turnos,
    refuerzos,
    puestos: o.fijas.map((m) => {
      const p = asignacion.get(m.id)!;
      return { mucama: m, puesto: esTurnoOperativo(p) ? p : 'FRANQUERA', franco: francoDe.get(m.id) ?? null };
    }),
    avisos,
  };
}

// ---- WhatsApp ---------------------------------------------------------------

export type ModoWhatsapp = 'DIA' | 'MUCAMA';

const estadoTexto = (e: MotivoAusencia) => (e === 'AUSENTE' ? 'ausente' : 'suspendida');

/** Texto limpio para pegar en el grupo de WhatsApp (*negrita* de WhatsApp, sin emojis). */
export function textoWhatsapp(
  lunes: string,
  mucamas: readonly Mucama[],
  mapa: Map<string, TurnoAsignado>,
  modo: ModoWhatsapp,
  refuerzos: readonly DiaRefuerzo[] = [],
): string {
  const dias = diasDeSemana(lunes);
  const lineas = [`*${NOMBRE_HOTEL} · Turnos de mucamas*`, `Semana del lunes ${ddmm(dias[0]!)} al domingo ${ddmm(dias[6]!)}`];
  const nombre = new Map(mucamas.map((m) => [m.id, m.nombre]));

  if (modo === 'DIA') {
    dias.forEach((fecha, i) => {
      lineas.push('', `*${DIAS_LARGOS[i]} ${ddmm(fecha)}*`);
      const c = coberturaDia(fecha, i, mucamas, mapa, refuerzos.find((r) => r.fecha === fecha));
      const base = c.lineas.filter((l) => !l.refuerzo);
      const extra = c.lineas.filter((l) => l.refuerzo);
      const texto = (l: LineaTurno) =>
        [
          ...l.personas.map((p) => (p.reemplazaA ? `${p.nombre} (reemplaza a ${p.reemplazaA})` : p.nombre)),
          ...l.sinCubrir.map((s) => `sin cubrir (${s.nombre} ${estadoTexto(s.estado)})`),
        ].join(', ');
      for (const l of base) lineas.push(`${conHorario(l.turno)}: ${texto(l)}`);
      for (const l of extra) lineas.push(`Refuerzo ${TURNO_CORTO[l.turno].toLowerCase()} (${TURNO_HORARIO[l.turno]}): ${texto(l)}`);
      if (c.refuerzo && c.refuerzo.cubiertos < c.refuerzo.cupos) {
        const k = c.refuerzo.cupos - c.refuerzo.cubiertos;
        lineas.push(`Refuerzo ${TURNO_CORTO[c.refuerzo.turno].toLowerCase()}: ${k === 1 ? 'falta 1' : `faltan ${k}`}`);
      }
      if (c.francos.length) lineas.push(`Franco: ${c.francos.join(', ')}`);
      if (!base.length && !extra.length && !c.francos.length && !c.refuerzo) lineas.push('Sin turnos asignados');
    });
  } else {
    const grupos = porPlantel(mucamas);
    const conTitulos = grupos.REFUERZO.length > 0 && grupos.FIJO.length > 0;
    for (const plantel of ['FIJO', 'REFUERZO'] as const) {
      if (!grupos[plantel].length) continue;
      if (conTitulos) lineas.push('', `*${PLANTEL_LABEL[plantel].toUpperCase()}*`);
      for (const m of grupos[plantel]) {
        lineas.push('', `*${m.nombre}*`);
        dias.forEach((fecha, i) => {
          const t = mapa.get(claveTurno(m.id, fecha));
          let txt = '-';
          if (t?.turno === 'FRANCO') txt = 'Franco';
          else if (t && t.estado !== 'ASIGNADO') txt = `${ESTADO_LABEL[t.estado]} (${TURNO_CORTO[t.turno].toLowerCase()})`;
          else if (t) {
            txt = `${TURNO_CORTO[t.turno]} ${TURNO_HORARIO[t.turno]}`;
            if (t.refuerzo) txt += ' (refuerzo)';
            if (t.reemplaza_a) txt += ` (reemplaza a ${nombre.get(t.reemplaza_a) ?? 'otra mucama'})`;
          }
          lineas.push(`${DIAS_CORTOS[i]} ${ddmm(fecha)}: ${txt}`);
        });
      }
    }
    if (!mucamas.length) lineas.push('', 'Sin mucamas cargadas');
  }
  return lineas.join('\n');
}

// ---- Mucamas ------------------------------------------------------------------

const limpiar = (s: string) => s.trim().replace(/\s+/g, ' ');

export function validarNombreMucama(raw: string, existentes: readonly Mucama[], idPropio?: string): string | null {
  const n = limpiar(raw);
  if (n.length < 2) return 'Escribí el nombre (mínimo 2 letras).';
  if (n.length > 40) return 'Máximo 40 caracteres.';
  if (existentes.some((m) => m.id !== idPropio && m.nombre.toLowerCase() === n.toLowerCase())) return 'Ya hay una mucama con ese nombre.';
  return null;
}

export const normalizarNombreMucama = (raw: string) => limpiar(raw);
