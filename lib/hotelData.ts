/**
 * Acceso a datos del módulo interno del hotel. Mismas reglas que `data.ts`:
 * nunca lanza, devuelve Result<T> con mensajes legibles.
 * La privacidad la garantiza la base (RLS + es_hotel_admin()), no la app.
 */
import { getSupabase, MENSAJE_SIN_CONFIG } from './supabase';
import { mensajeError } from './data';
import type { MedioPago, Result, TipoMovimiento } from './types';
import { esTurnoRecepcion, type MovimientoInterno, type Novedad, type NuevoMovimientoInterno, type TurnoRecepcion } from './hotel';
import {
  esEstadoTurno,
  esTurno,
  esTurnoCelda,
  esTurnoOperativo,
  SEMANA_LIBRE,
  type DiaRefuerzo,
  type MotivoAusencia,
  type Mucama,
  type TurnoAsignado,
  type TurnoCelda,
} from './hotelTurnos';

type Row = Record<string, unknown>;

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strONull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

const SIN_MIGRACION = 'Falta crear el módulo del hotel en Supabase: corré la migración supabase/migrations/005_hotel_interno.sql.';

function error(err: { message?: string; code?: string } | null | undefined): string {
  const m = err?.message ?? '';
  if (err?.code === '42P01' || err?.code === 'PGRST205' || err?.code === 'PGRST202' || /could not find the (table|function)/i.test(m))
    return SIN_MIGRACION;
  if (err?.code === '42501' || /row-level security|permission denied/i.test(m))
    return 'No tenés acceso al módulo interno del hotel. Pedí que agreguen tu email en hotel_accesos.';
  return mensajeError(err);
}

function mapInterno(r: Row): MovimientoInterno {
  const declarado = strONull(r.rolher_movimiento_id);
  return {
    id: str(r.id),
    fecha: str(r.fecha),
    tipo: (r.tipo === 'EGRESO' ? 'EGRESO' : 'INGRESO') as TipoMovimiento,
    categoria: str(r.categoria),
    descripcion: strONull(r.descripcion),
    monto: num(r.monto),
    medio_pago: (str(r.medio_pago) || 'EFECTIVO') as MedioPago,
    turno_recepcion: esTurnoRecepcion(r.turno_recepcion) ? r.turno_recepcion : null,
    recepcionista: strONull(r.recepcionista),
    cantidad_turnos: r.cantidad_turnos == null ? null : num(r.cantidad_turnos),
    // El estado lo calcula la base; se deriva igual del vínculo por si llega sin la columna.
    estado: declarado ? 'DECLARADO' : 'PRIVADO',
    rolher_movimiento_id: declarado,
    monto_declarado: r.monto_declarado == null ? null : num(r.monto_declarado),
    declarado_at: strONull(r.declarado_at),
    declarado_por_email: strONull(r.declarado_por_email),
    created_at: str(r.created_at),
  };
}

function mapMucama(r: Row): Mucama {
  const sem = Array.isArray(r.semana_habitual) ? r.semana_habitual : [];
  return {
    id: str(r.id),
    nombre: str(r.nombre),
    activa: r.activa !== false,
    orden: num(r.orden ?? 100),
    plantel: r.plantel === 'REFUERZO' ? 'REFUERZO' : 'FIJO',
    semana_habitual: SEMANA_LIBRE.map((_, i) => (esTurnoCelda(sem[i]) ? (sem[i] as TurnoCelda) : 'LIBRE')),
  };
}

const mapTurno = (r: Row): TurnoAsignado => ({
  mucama_id: str(r.mucama_id),
  fecha: str(r.fecha),
  turno: esTurno(r.turno) ? r.turno : 'FRANCO',
  refuerzo: r.refuerzo === true,
  estado: esEstadoTurno(r.estado) ? r.estado : 'ASIGNADO',
  reemplaza_a: strONull(r.reemplaza_a),
});

const mapRefuerzo = (r: Row): DiaRefuerzo => ({
  fecha: str(r.fecha),
  turno: esTurnoOperativo(r.turno) ? r.turno : 'NOCHE',
  cupos: Math.max(1, num(r.cupos)),
});

const SIN_MIGRACION_TURNOS =
  'Falta actualizar los turnos del hotel en Supabase: corré la migración supabase/migrations/006_hotel_turnos_refuerzos.sql.';

/** Errores de turnos: si faltan las columnas o funciones nuevas, pide la migración 006. */
function errorTurnos(err: { message?: string; code?: string } | null | undefined): string {
  const m = err?.message ?? '';
  if (
    ['42703', 'PGRST204', 'PGRST202', 'PGRST205', '42P01'].includes(err?.code ?? '') ||
    /column .* does not exist|could not find the .*(column|function|table)/i.test(m)
  )
    return SIN_MIGRACION_TURNOS;
  return error(err);
}

// ---- Acceso ----------------------------------------------------------------

/** true si el usuario tiene rol hotel_admin. Ante cualquier error, false (no muestra nada). */
/**
 * Estado del acceso al módulo interno:
 * - `admin`: el email está en hotel_accesos.
 * - `sin_acceso`: sesión válida pero el email no está en hotel_accesos.
 * - `sin_migracion`: la base todavía no tiene la migración 005 (no existe es_hotel_admin).
 * - `error`: no se pudo consultar (red, sin configuración).
 */
export type EstadoAccesoHotel = 'admin' | 'sin_acceso' | 'sin_migracion' | 'error';

export async function fetchEstadoAccesoHotel(): Promise<EstadoAccesoHotel> {
  const sb = getSupabase();
  if (!sb) return 'error';
  try {
    const { data, error: err } = await sb.rpc('es_hotel_admin');
    if (err) {
      const sinFuncion = err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message);
      return sinFuncion ? 'sin_migracion' : 'error';
    }
    return data === true ? 'admin' : 'sin_acceso';
  } catch {
    return 'error';
  }
}

// ---- Caja interna ----------------------------------------------------------

export async function fetchMovimientosInternos(desde: string, hasta: string): Promise<Result<MovimientoInterno[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error: err } = await sb
    .from('hotel_movimientos_internos')
    .select('*')
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: false })
    .limit(5000);
  if (err) return { data: null, error: error(err) };
  return { data: (data ?? []).map(mapInterno), error: null };
}

export async function guardarMovimientoInterno(m: NuevoMovimientoInterno, id?: string): Promise<Result<MovimientoInterno>> {
  if (!(m.monto > 0)) return { data: null, error: 'El monto debe ser mayor a 0.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const q = id
    ? sb.from('hotel_movimientos_internos').update(m).eq('id', id).select('*').maybeSingle()
    : sb.from('hotel_movimientos_internos').insert(m).select('*').single();
  const { data, error: err } = await q;
  if (err) return { data: null, error: error(err) };
  if (!data) return { data: null, error: 'El movimiento ya no existe.' };
  return { data: mapInterno(data as Row), error: null };
}

/** Cierre de recepción: guarda las filas (efectivo y/o tarjeta) en una sola operación (todo o nada). */
export async function guardarCierre(filas: NuevoMovimientoInterno[]): Promise<Result<MovimientoInterno[]>> {
  if (!filas.length || filas.some((f) => !(f.monto > 0))) return { data: null, error: 'Cargá el efectivo, la tarjeta o ambos.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error: err } = await sb.from('hotel_movimientos_internos').insert(filas).select('*');
  if (err) return { data: null, error: error(err) };
  return { data: (data ?? []).map((x) => mapInterno(x as Row)), error: null };
}

/** Máximo de filas por importación (una planilla mensual son ~150). */
export const IMPORTACION_MAXIMA = 3000;

/**
 * Importación de la planilla: inserta todas las filas en un solo pedido, así se guarda todo o
 * nada (si una fila falla, no queda media planilla cargada). Entran como Privado.
 */
export async function importarMovimientosInternos(filas: NuevoMovimientoInterno[]): Promise<Result<number>> {
  if (!filas.length) return { data: null, error: 'No hay movimientos nuevos para importar.' };
  if (filas.length > IMPORTACION_MAXIMA) return { data: null, error: `Son demasiadas filas (${filas.length}); el máximo es ${IMPORTACION_MAXIMA}.` };
  if (filas.some((f) => !(f.monto > 0))) return { data: null, error: 'Hay filas con monto inválido.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err, count } = await sb.from('hotel_movimientos_internos').insert(filas, { count: 'exact' });
  if (err) return { data: null, error: error(err) };
  return { data: count ?? filas.length, error: null };
}

export async function eliminarMovimientoInterno(id: string): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.from('hotel_movimientos_internos').delete().eq('id', id);
  if (err) return { data: null, error: error(err) };
  return { data: true, error: null };
}

/** Puente: crea el movimiento oficial (HOTEL) y marca el interno como declarado, en una sola transacción. */
export async function declararEnRolHer(
  id: string,
  datos: { categoria: string; monto: number; descripcion: string | null },
): Promise<Result<MovimientoInterno>> {
  if (!(datos.monto > 0)) return { data: null, error: 'El monto debe ser mayor a 0.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.rpc('hotel_declarar_movimiento', {
    p_id: id,
    p_categoria: datos.categoria,
    p_monto: datos.monto,
    p_descripcion: datos.descripcion ?? '',
  });
  if (err) return { data: null, error: error(err) };
  const { data, error: err2 } = await sb.from('hotel_movimientos_internos').select('*').eq('id', id).maybeSingle();
  if (err2 || !data) return { data: null, error: err2 ? error(err2) : 'Se declaró, pero no se pudo releer el movimiento. Recargá la página.' };
  return { data: mapInterno(data as Row), error: null };
}

// ---- Mucamas y turnos ------------------------------------------------------

export async function fetchMucamas(): Promise<Result<Mucama[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error: err } = await sb.from('hotel_mucamas').select('*').order('orden').order('nombre');
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: (data ?? []).map(mapMucama), error: null };
}

export async function guardarMucama(
  m: Pick<Mucama, 'nombre' | 'semana_habitual' | 'plantel'> & Partial<Pick<Mucama, 'activa' | 'orden'>>,
  id?: string,
): Promise<Result<Mucama>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const q = id
    ? sb.from('hotel_mucamas').update(m).eq('id', id).select('*').maybeSingle()
    : sb.from('hotel_mucamas').insert(m).select('*').single();
  const { data, error: err } = await q;
  if (err) return { data: null, error: err.code === '23505' ? 'Ya hay una mucama con ese nombre.' : errorTurnos(err) };
  if (!data) return { data: null, error: 'La mucama ya no existe.' };
  return { data: mapMucama(data as Row), error: null };
}

const COLUMNAS_TURNO = 'mucama_id, fecha, turno, refuerzo, estado, reemplaza_a';

export async function fetchTurnos(desde: string, hasta: string): Promise<Result<TurnoAsignado[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error: err } = await sb.from('hotel_turnos_mucamas').select(COLUMNAS_TURNO).gte('fecha', desde).lte('fecha', hasta);
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: (data ?? []).map((r) => mapTurno(r as Row)), error: null };
}

const filaTurno = (t: TurnoAsignado) => ({
  mucama_id: t.mucama_id,
  fecha: t.fecha,
  turno: t.turno,
  refuerzo: t.refuerzo,
  estado: t.estado,
  reemplaza_a: t.reemplaza_a,
});

/** Asigna (o borra, si es LIBRE) el turno de una mucama en un día. */
export async function guardarTurno(t: TurnoAsignado | { mucama_id: string; fecha: string; turno: 'LIBRE' }): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } =
    t.turno === 'LIBRE'
      ? await sb.from('hotel_turnos_mucamas').delete().eq('mucama_id', t.mucama_id).eq('fecha', t.fecha)
      : await sb.from('hotel_turnos_mucamas').upsert(filaTurno(t as TurnoAsignado), { onConflict: 'mucama_id,fecha' });
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

/** Carga varios turnos de una vez (rellenar la semana). */
export async function guardarTurnos(turnos: TurnoAsignado[]): Promise<Result<true>> {
  if (!turnos.length) return { data: true, error: null };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.from('hotel_turnos_mucamas').upsert(turnos.map(filaTurno), { onConflict: 'mucama_id,fecha' });
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

/** Marca una ausencia o suspensión sin reemplazo. */
export async function marcarAusencia(mucamaId: string, fecha: string, motivo: MotivoAusencia): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.from('hotel_turnos_mucamas').update({ estado: motivo }).eq('mucama_id', mucamaId).eq('fecha', fecha);
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

/** Ausencia + reemplazo en una sola operación (función de la base, atómica). */
export async function reemplazarTurno(mucamaId: string, fecha: string, reemplazoId: string, motivo: MotivoAusencia): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.rpc('hotel_reemplazar_turno', {
    p_mucama_id: mucamaId,
    p_fecha: fecha,
    p_reemplazo_id: reemplazoId,
    p_motivo: motivo,
  });
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

/** Vuelve a dejar el turno asignado y quita el reemplazo, si lo había. */
export async function quitarAusencia(mucamaId: string, fecha: string): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.rpc('hotel_quitar_ausencia', { p_mucama_id: mucamaId, p_fecha: fecha });
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

export async function fetchRefuerzos(desde: string, hasta: string): Promise<Result<DiaRefuerzo[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error: err } = await sb.from('hotel_refuerzos').select('fecha, turno, cupos').gte('fecha', desde).lte('fecha', hasta);
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: (data ?? []).map((r) => mapRefuerzo(r as Row)), error: null };
}

/** Marca (o actualiza) un día con refuerzo; con `null` lo quita. */
export async function guardarRefuerzo(fecha: string, dia: Omit<DiaRefuerzo, 'fecha'> | null): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = dia
    ? await sb.from('hotel_refuerzos').upsert({ fecha, turno: dia.turno, cupos: dia.cupos }, { onConflict: 'fecha' })
    : await sb.from('hotel_refuerzos').delete().eq('fecha', fecha);
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

/** Guarda una semana generada (reemplaza turnos y refuerzos de lunes a domingo, todo junto). */
export async function guardarSemana(lunes: string, turnos: TurnoAsignado[], refuerzos: DiaRefuerzo[]): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.rpc('hotel_guardar_semana', {
    p_lunes: lunes,
    p_turnos: turnos.map((t) => ({ mucama_id: t.mucama_id, fecha: t.fecha, turno: t.turno, refuerzo: t.refuerzo })),
    p_refuerzos: refuerzos,
  });
  if (err) return { data: null, error: errorTurnos(err) };
  return { data: true, error: null };
}

// ---- Novedades / pendientes de recepción (migración 008) --------------------

export const SIN_MIGRACION_NOVEDADES = 'Para guardar novedades y pendientes, corré la migración supabase/migrations/008_hotel_novedades.sql.';

const faltaTabla = (err: { message?: string; code?: string } | null | undefined) =>
  ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(err?.code ?? '') || /could not find the .*(table|column)|does not exist/i.test(err?.message ?? '');

function errorNovedades(err: { message?: string; code?: string } | null | undefined): string {
  if (faltaTabla(err)) return SIN_MIGRACION_NOVEDADES;
  if (err?.code === '23505') return 'Ese cierre ya tiene una novedad. Editala desde su tarjeta.';
  return error(err);
}

const COLS_NOVEDAD = 'id, fecha, turno_recepcion, recepcionista, texto, pendiente, resuelta_at, created_at';

function mapNovedad(r: Row): Novedad | null {
  if (!esTurnoRecepcion(r.turno_recepcion)) return null;
  return {
    id: str(r.id),
    fecha: str(r.fecha),
    turno_recepcion: r.turno_recepcion,
    recepcionista: str(r.recepcionista),
    texto: str(r.texto),
    pendiente: r.pendiente === true,
    resuelta_at: strONull(r.resuelta_at),
    created_at: str(r.created_at),
  };
}

/**
 * Novedades del mes + todos los pendientes abiertos (de cualquier mes), sin duplicados.
 * `sinMigracion` avisa que la tabla todavía no existe: la caja sigue funcionando sin notas.
 */
export async function fetchNovedades(desde: string, hasta: string): Promise<Result<{ novedades: Novedad[]; sinMigracion: boolean }>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const [mes, pend] = await Promise.all([
    sb.from('hotel_novedades').select(COLS_NOVEDAD).gte('fecha', desde).lte('fecha', hasta),
    sb.from('hotel_novedades').select(COLS_NOVEDAD).eq('pendiente', true).is('resuelta_at', null).order('fecha', { ascending: true }).limit(200),
  ]);
  const err = mes.error ?? pend.error;
  if (err) return faltaTabla(err) ? { data: { novedades: [], sinMigracion: true }, error: null } : { data: null, error: errorNovedades(err) };
  const porId = new Map<string, Novedad>();
  for (const r of [...(mes.data ?? []), ...(pend.data ?? [])]) {
    const n = mapNovedad(r as Row);
    if (n) porId.set(n.id, n);
  }
  return { data: { novedades: [...porId.values()], sinMigracion: false }, error: null };
}

export interface NovedadEntrada {
  fecha: string;
  turno_recepcion: TurnoRecepcion;
  recepcionista: string | null;
  texto: string;
  pendiente: boolean;
}

/** Crea o actualiza la novedad de un cierre. Si `id` viene y el texto está vacío, la borra (devuelve null). */
export async function guardarNovedad(n: NovedadEntrada, id?: string): Promise<Result<Novedad | null>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const texto = n.texto.trim().replace(/\s+/g, ' ').slice(0, 280);
  if (!texto) {
    if (!id) return { data: null, error: null };
    const del = await sb.from('hotel_novedades').delete().eq('id', id);
    return del.error ? { data: null, error: errorNovedades(del.error) } : { data: null, error: null };
  }
  const fila = {
    fecha: n.fecha,
    turno_recepcion: n.turno_recepcion,
    recepcionista: (n.recepcionista ?? '').trim().replace(/\s+/g, ' ').slice(0, 40),
    texto,
    pendiente: n.pendiente,
  };
  const res = id
    ? await sb.from('hotel_novedades').update(fila).eq('id', id).select(COLS_NOVEDAD).maybeSingle()
    : await sb.from('hotel_novedades').insert(fila).select(COLS_NOVEDAD).maybeSingle();
  if (res.error) return { data: null, error: errorNovedades(res.error) };
  const nov = res.data ? mapNovedad(res.data as Row) : null;
  return nov ? { data: nov, error: null } : { data: null, error: 'No se pudo releer la novedad. Recargá la página.' };
}

/** Marca un pendiente como resuelto (la base sella cuándo y quién) o lo reabre. */
export async function resolverNovedad(id: string, resuelta = true): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb
    .from('hotel_novedades')
    .update({ resuelta_at: resuelta ? new Date().toISOString() : null })
    .eq('id', id);
  return err ? { data: null, error: errorNovedades(err) } : { data: true, error: null };
}
