/**
 * Acceso a datos del módulo interno del hotel. Mismas reglas que `data.ts`:
 * nunca lanza, devuelve Result<T> con mensajes legibles.
 * La privacidad la garantiza la base (RLS + es_hotel_admin()), no la app.
 */
import { getSupabase, MENSAJE_SIN_CONFIG } from './supabase';
import { mensajeError } from './data';
import type { MedioPago, Result, TipoMovimiento } from './types';
import {
  esTurnoCelda,
  esTurnoRecepcion,
  SEMANA_LIBRE,
  type Mucama,
  type MovimientoInterno,
  type NuevoMovimientoInterno,
  type Turno,
  type TurnoAsignado,
  type TurnoCelda,
} from './hotel';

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
    semana_habitual: SEMANA_LIBRE.map((_, i) => (esTurnoCelda(sem[i]) ? (sem[i] as TurnoCelda) : 'LIBRE')),
  };
}

const mapTurno = (r: Row): TurnoAsignado => ({ mucama_id: str(r.mucama_id), fecha: str(r.fecha), turno: str(r.turno) as Turno });

// ---- Acceso ----------------------------------------------------------------

/** true si el usuario tiene rol hotel_admin. Ante cualquier error, false (no muestra nada). */
export async function fetchAccesoHotel(): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) return false;
  try {
    const { data, error: err } = await sb.rpc('es_hotel_admin');
    return !err && data === true;
  } catch {
    return false;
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
  if (err) return { data: null, error: error(err) };
  return { data: (data ?? []).map(mapMucama), error: null };
}

export async function guardarMucama(
  m: Pick<Mucama, 'nombre' | 'semana_habitual'> & Partial<Pick<Mucama, 'activa' | 'orden'>>,
  id?: string,
): Promise<Result<Mucama>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const q = id
    ? sb.from('hotel_mucamas').update(m).eq('id', id).select('*').maybeSingle()
    : sb.from('hotel_mucamas').insert(m).select('*').single();
  const { data, error: err } = await q;
  if (err) return { data: null, error: err.code === '23505' ? 'Ya hay una mucama con ese nombre.' : error(err) };
  if (!data) return { data: null, error: 'La mucama ya no existe.' };
  return { data: mapMucama(data as Row), error: null };
}

export async function fetchTurnos(desde: string, hasta: string): Promise<Result<TurnoAsignado[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error: err } = await sb.from('hotel_turnos_mucamas').select('mucama_id, fecha, turno').gte('fecha', desde).lte('fecha', hasta);
  if (err) return { data: null, error: error(err) };
  return { data: (data ?? []).map(mapTurno), error: null };
}

/** Asigna (o borra, si es LIBRE) el turno de una mucama en un día. */
export async function guardarTurno(mucamaId: string, fecha: string, turno: TurnoCelda): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } =
    turno === 'LIBRE'
      ? await sb.from('hotel_turnos_mucamas').delete().eq('mucama_id', mucamaId).eq('fecha', fecha)
      : await sb.from('hotel_turnos_mucamas').upsert({ mucama_id: mucamaId, fecha, turno }, { onConflict: 'mucama_id,fecha' });
  if (err) return { data: null, error: error(err) };
  return { data: true, error: null };
}

/** Carga varios turnos de una vez (rellenar la semana). */
export async function guardarTurnos(turnos: TurnoAsignado[]): Promise<Result<true>> {
  if (!turnos.length) return { data: true, error: null };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error: err } = await sb.from('hotel_turnos_mucamas').upsert(turnos, { onConflict: 'mucama_id,fecha' });
  if (err) return { data: null, error: error(err) };
  return { data: true, error: null };
}
