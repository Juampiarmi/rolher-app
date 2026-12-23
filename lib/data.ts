/**
 * Capa de acceso a datos. Todas las funciones:
 *   - nunca lanzan: devuelven Result<T> con data o un mensaje de error legible;
 *   - normalizan los valores que llegan de PostgREST (numeric → number, nulls).
 */
import { getSupabase, MENSAJE_SIN_CONFIG } from './supabase';
import type {
  Caja,
  CantidadCuotas,
  Categoria,
  Cuota,
  EstadoCuota,
  MedioPago,
  Movimiento,
  NuevoMovimiento,
  NuevoTraspaso,
  NuevoVehiculo,
  Result,
  TipoMovimiento,
  Traspaso,
  Vehiculo,
} from './types';
import { CAJAS } from './types';
import { sedeValida } from './sedes';
import { hoyISO } from './format';

type Row = Record<string, unknown>;

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const numONull = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strONull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

export function mensajeError(err: { message?: string; code?: string } | null | undefined): string {
  if (!err) return 'Error desconocido.';
  if (err.code === '23505') return 'Ya existe un registro con esos datos (duplicado).';
  if (err.code === '23514') return 'Los datos no cumplen las reglas de validación de la base.';
  if (err.code === '23503') return 'Referencia inválida (unidad o vehículo inexistente).';
  if (err.code === '42501') return 'Sin permisos para esta operación (revisá las políticas RLS).';
  // Reglas de negocio de los triggers (ej. venta con cuotas ya cobradas): el mensaje ya es para el usuario.
  if (err.code === 'P0001' && err.message) return err.message;
  // Tabla nueva todavía no creada en Supabase (falta correr una migración).
  if (err.code === '42P01' || err.code === 'PGRST205' || /could not find the table/i.test(err.message ?? ''))
    return 'Falta crear esta tabla en Supabase: corré la migración pendiente (supabase/migrations/004).';
  if (err.message?.toLowerCase().includes('failed to fetch'))
    return 'Sin conexión con el servidor. Revisá tu red e intentá de nuevo.';
  return err.message || 'Error inesperado.';
}

function mapMovimiento(r: Row): Movimiento {
  return {
    id: str(r.id),
    fecha: str(r.fecha),
    unidad: str(r.unidad),
    tipo: (r.tipo === 'EGRESO' ? 'EGRESO' : 'INGRESO') as TipoMovimiento,
    categoria: str(r.categoria),
    monto: num(r.monto),
    medio_pago: (str(r.medio_pago) || 'EFECTIVO') as MedioPago,
    cuotas: ([1, 3, 6].includes(num(r.cuotas)) ? num(r.cuotas) : 1) as CantidadCuotas,
    vehiculo_id: strONull(r.vehiculo_id),
    descripcion: strONull(r.descripcion),
    sede: sedeValida(r.sede),
    created_at: str(r.created_at),
    creado_por_email: strONull(r.creado_por_email),
    updated_at: strONull(r.updated_at),
    editado_por_email: strONull(r.editado_por_email),
  };
}

export function mapVehiculo(r: Row): Vehiculo {
  return {
    id: str(r.id),
    patente: str(r.patente),
    marca: str(r.marca),
    modelo: str(r.modelo),
    anio: numONull(r.anio),
    unidad: str(r.unidad),
    km_actual: numONull(r.km_actual),
    service_km_proximo: numONull(r.service_km_proximo),
    vtv_vencimiento: strONull(r.vtv_vencimiento),
    seguro_vencimiento: strONull(r.seguro_vencimiento),
    activo: r.activo !== false,
    created_at: str(r.created_at),
  };
}

function mapCuota(r: Row): Cuota {
  const mov = (Array.isArray(r.movimientos) ? r.movimientos[0] : r.movimientos) as Row | null;
  return {
    id: str(r.id),
    movimiento_id: str(r.movimiento_id),
    numero: num(r.numero),
    total_cuotas: num(r.total_cuotas),
    monto: num(r.monto),
    fecha_vencimiento: str(r.fecha_vencimiento),
    estado: (r.estado === 'COBRADA' ? 'COBRADA' : 'PENDIENTE') as EstadoCuota,
    fecha_cobro: strONull(r.fecha_cobro),
    unidad: str(mov?.unidad),
    sede: sedeValida(mov?.sede),
    categoria: str(mov?.categoria),
    descripcion: strONull(mov?.descripcion),
  };
}

// ---------------------------------------------------------------------------
// Unidades
// ---------------------------------------------------------------------------

export async function fetchUnidades(signal?: AbortSignal): Promise<Result<string[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  let q = sb.from('unidades').select('nombre').eq('activa', true).order('id');
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  if (error) return { data: null, error: mensajeError(error) };
  const nombres = (data ?? []).map((r: Row) => str(r.nombre).trim().toUpperCase()).filter(Boolean);
  return { data: nombres, error: null };
}

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------

export async function fetchMovimientos(opts: { desde?: string } = {}): Promise<Result<Movimiento[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  let q = sb.from('movimientos').select('*').order('fecha', { ascending: false }).limit(5000);
  if (opts.desde) q = q.gte('fecha', opts.desde);
  const { data, error } = await q;
  if (error) return { data: null, error: mensajeError(error) };
  return { data: (data ?? []).map(mapMovimiento), error: null };
}

/** La columna `sede` todavía no existe (falta la migración 009). */
const faltaColumnaSede = (err: { message?: string; code?: string }) =>
  (err.code === 'PGRST204' || err.code === '42703') && /sede/i.test(err.message ?? '');

export const MENSAJE_FALTA_SEDE =
  'Para cargar movimientos de UBER Salta falta correr la migración 009 en Supabase (supabase/migrations/009_uber_sede.sql).';

/**
 * Inserta / actualiza tolerando una base sin la migración 009: si la columna `sede` no
 * existe y el movimiento es de Tucumán (el default), se reintenta sin ella.
 */
async function escribirConSede<T>(
  m: NuevoMovimiento,
  escribir: (payload: Partial<NuevoMovimiento>) => PromiseLike<{ data: T; error: { message?: string; code?: string } | null }>,
): Promise<{ data: T | null; error: string | null }> {
  const r = await escribir(m);
  if (!r.error) return { data: r.data, error: null };
  if (!faltaColumnaSede(r.error)) return { data: null, error: mensajeError(r.error) };
  if (m.sede !== 'TUCUMAN') return { data: null, error: MENSAJE_FALTA_SEDE };
  const { sede: _omitida, ...sinSede } = m;
  void _omitida;
  const r2 = await escribir(sinSede);
  return r2.error ? { data: null, error: mensajeError(r2.error) } : { data: r2.data, error: null };
}

export async function insertMovimiento(m: NuevoMovimiento): Promise<Result<Movimiento>> {
  // Doble validación: la base también lo impide con CHECK constraints.
  if (!(m.monto > 0)) return { data: null, error: 'El monto debe ser mayor a 0.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await escribirConSede(m, (p) => sb.from('movimientos').insert(p).select('*').single());
  if (error !== null) return { data: null, error };
  return { data: mapMovimiento(data as Row), error: null };
}

export async function updateMovimiento(id: string, m: NuevoMovimiento): Promise<Result<Movimiento>> {
  if (!id) return { data: null, error: 'Movimiento inválido.' };
  if (!(m.monto > 0)) return { data: null, error: 'El monto debe ser mayor a 0.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  // Autoría, updated_at y regeneración de cuotas los resuelve la base (triggers).
  const { data, error } = await escribirConSede(m, (p) => sb.from('movimientos').update(p).eq('id', id).select('*').maybeSingle());
  if (error !== null) return { data: null, error };
  if (!data) return { data: null, error: 'El movimiento ya no existe (puede haber sido eliminado).' };
  return { data: mapMovimiento(data as Row), error: null };
}

export async function deleteMovimiento(id: string): Promise<Result<true>> {
  if (!id) return { data: null, error: 'Movimiento inválido.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  // Las cuotas se eliminan en cascada (FK) y la base registra el borrado en `auditoria`.
  const { error, count } = await sb.from('movimientos').delete({ count: 'exact' }).eq('id', id);
  if (error) return { data: null, error: mensajeError(error) };
  if (count === 0) return { data: null, error: 'No se eliminó: el movimiento ya no existe o no tenés permiso.' };
  return { data: true, error: null };
}

// ---------------------------------------------------------------------------
// Cuotas
// ---------------------------------------------------------------------------

export async function fetchCuotas(): Promise<Result<Cuota[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb
    .from('plan_cuotas')
    .select('*, movimientos(*)')
    .order('fecha_vencimiento', { ascending: true })
    .limit(5000);
  if (error) return { data: null, error: mensajeError(error) };
  return { data: (data ?? []).map(mapCuota), error: null };
}

export async function marcarCuota(id: string, cobrada: boolean): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error } = await sb
    .from('plan_cuotas')
    .update(cobrada ? { estado: 'COBRADA', fecha_cobro: hoyISO() } : { estado: 'PENDIENTE', fecha_cobro: null })
    .eq('id', id);
  if (error) return { data: null, error: mensajeError(error) };
  return { data: true, error: null };
}

// ---------------------------------------------------------------------------
// Vehículos
// ---------------------------------------------------------------------------

export async function fetchVehiculos(): Promise<Result<Vehiculo[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb
    .from('vehiculos')
    .select('*')
    .eq('activo', true)
    .order('patente');
  if (error) return { data: null, error: mensajeError(error) };
  return { data: (data ?? []).map(mapVehiculo), error: null };
}

export async function insertVehiculo(v: NuevoVehiculo): Promise<Result<Vehiculo>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb.from('vehiculos').insert(v).select('*').single();
  if (error) {
    if (error.code === '23505') return { data: null, error: `La patente ${v.patente} ya está registrada.` };
    return { data: null, error: mensajeError(error) };
  }
  return { data: mapVehiculo(data as Row), error: null };
}

// ---------------------------------------------------------------------------
// Categorías (migración 004)
// ---------------------------------------------------------------------------

function mapCategoria(r: Row): Categoria {
  return {
    id: str(r.id),
    nombre: str(r.nombre),
    tipo: (r.tipo === 'EGRESO' ? 'EGRESO' : 'INGRESO') as TipoMovimiento,
    activa: r.activa !== false,
    orden: num(r.orden),
  };
}

export async function fetchCategorias(signal?: AbortSignal): Promise<Result<Categoria[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  let q = sb.from('categorias').select('id, nombre, tipo, activa, orden').order('orden').order('nombre');
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  if (error) return { data: null, error: mensajeError(error) };
  return { data: (data ?? []).map(mapCategoria), error: null };
}

export async function insertCategoria(c: { nombre: string; tipo: TipoMovimiento }): Promise<Result<Categoria>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb.from('categorias').insert(c).select('id, nombre, tipo, activa, orden').single();
  if (error)
    return { data: null, error: error.code === '23505' ? `Ya existe la categoría "${c.nombre}" para ese tipo.` : mensajeError(error) };
  return { data: mapCategoria(data as Row), error: null };
}

export async function setCategoriaActiva(id: string, activa: boolean): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb.from('categorias').update({ activa }).eq('id', id).select('id').maybeSingle();
  if (error) return { data: null, error: mensajeError(error) };
  if (!data) return { data: null, error: 'La categoría ya no existe.' };
  return { data: true, error: null };
}

// ---------------------------------------------------------------------------
// Traspasos entre cajas (migración 004)
// ---------------------------------------------------------------------------

const caja = (v: unknown): Caja => (CAJAS.includes(v as Caja) ? (v as Caja) : 'EFECTIVO');

function mapTraspaso(r: Row): Traspaso {
  return {
    id: str(r.id),
    fecha: str(r.fecha),
    unidad: str(r.unidad),
    origen: caja(r.origen),
    destino: caja(r.destino),
    monto: num(r.monto),
    descripcion: strONull(r.descripcion),
    created_at: str(r.created_at),
    creado_por_email: strONull(r.creado_por_email),
  };
}

export async function fetchTraspasos(): Promise<Result<Traspaso[]>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb
    .from('traspasos')
    .select('*')
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(5000);
  if (error) return { data: null, error: mensajeError(error) };
  return { data: (data ?? []).map(mapTraspaso), error: null };
}

export async function insertTraspaso(t: NuevoTraspaso): Promise<Result<Traspaso>> {
  if (!(t.monto > 0)) return { data: null, error: 'El monto debe ser mayor a 0.' };
  if (t.origen === t.destino) return { data: null, error: 'Elegí dos cajas distintas.' };
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { data, error } = await sb.from('traspasos').insert(t).select('*').single();
  if (error) return { data: null, error: mensajeError(error) };
  return { data: mapTraspaso(data as Row), error: null };
}

export async function deleteTraspaso(id: string): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  const { error, count } = await sb.from('traspasos').delete({ count: 'exact' }).eq('id', id);
  if (error) return { data: null, error: mensajeError(error) };
  if (count === 0) return { data: null, error: 'No se eliminó: el traspaso ya no existe o no tenés permiso.' };
  return { data: true, error: null };
}
