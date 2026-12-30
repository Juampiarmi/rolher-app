/** Modelo de dominio de RolHer App. Espejo de supabase/schema.sql. */
import type { Sede } from './sedes';

export const UNIDADES_FALLBACK = ['UBER', 'TRY', 'HOTEL', 'ESTRUCTURA'] as const;
export type Unidad = string;

/** Unidad de gastos fijos compartidos (contador, impuestos generales, seguros). No tiene vehículos. */
export const UNIDAD_ESTRUCTURA = 'ESTRUCTURA';
/** Unidades donde un INGRESO puede atribuirse a una patente (rentabilidad por vehículo). */
export const UNIDADES_INGRESO_VEHICULO: readonly string[] = ['UBER', 'TRY'];

export const TIPOS_MOVIMIENTO = ['INGRESO', 'EGRESO'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const MEDIOS_PAGO = ['EFECTIVO', 'TRANSFERENCIA', 'MERCADO_PAGO', 'TARJETA'] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];

export const MEDIO_PAGO_LABEL: Record<MedioPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  MERCADO_PAGO: 'Mercado Pago',
  TARJETA: 'Tarjeta',
};

export const CUOTAS_PERMITIDAS = [1, 3, 6] as const;
export type CantidadCuotas = (typeof CUOTAS_PERMITIDAS)[number];

/**
 * Categoría obligatoria de egreso para los retiros personales de los socios.
 * No es gasto operativo: se informa aparte y no reduce la rentabilidad del negocio
 * (sí reduce la caja). Nunca lleva patente y no se puede archivar.
 */
export const CATEGORIA_RETIRO = 'Retiro de socio';

export const esRetiro = (m: { tipo: TipoMovimiento; categoria: string }) => m.tipo === 'EGRESO' && m.categoria === CATEGORIA_RETIRO;

/**
 * Categorías que se sugieren primero según la unidad (el resto sigue disponible igual).
 * UBER: el reintegro de GNC es un ingreso habitual de la flota.
 */
export const CATEGORIAS_SUGERIDAS: Partial<Record<string, Partial<Record<TipoMovimiento, readonly string[]>>>> = {
  UBER: { INGRESO: ['Viajes', 'Reintegro GNC'] },
};

export const CATEGORIAS: Record<TipoMovimiento, readonly string[]> = {
  INGRESO: ['Viajes', 'Reintegro GNC', 'Alquiler', 'Hospedaje', 'Servicios', 'Ventas', 'Venta de autos', 'Siniestros', 'Otros ingresos'],
  EGRESO: [
    'Combustible',
    'Mantenimiento',
    'Seguro',
    'VTV',
    'Patente / Impuestos',
    'Impuestos generales',
    'Honorarios contables',
    'Cuotas planes de ahorro',
    'Alquiler oficina / galpón',
    'Compra de autos',
    'Sueldos',
    'Insumos',
    'Viáticos',
    'Servicios',
    'Comisiones',
    'Otros egresos',
    CATEGORIA_RETIRO,
  ],
};

/** Categoría editable (tabla `categorias`, migración 004). Se archivan, nunca se borran. */
export interface Categoria {
  id: string;
  nombre: string;
  tipo: TipoMovimiento;
  activa: boolean;
  orden: number;
}

/** Cajas donde está la plata (mismo criterio que la caja por medio de pago). */
export const CAJAS = ['EFECTIVO', 'DIGITAL', 'TARJETA'] as const;
export type Caja = (typeof CAJAS)[number];

export const CAJA_LABEL: Record<Caja, string> = {
  EFECTIVO: 'Efectivo',
  DIGITAL: 'Digital',
  TARJETA: 'Tarjeta',
};

/** Traspaso interno entre cajas: no es ingreso ni egreso, solo mueve saldo. */
export interface Traspaso {
  id: string;
  fecha: string;
  unidad: Unidad;
  origen: Caja;
  destino: Caja;
  monto: number;
  descripcion: string | null;
  created_at: string;
  creado_por_email: string | null;
}

export type NuevoTraspaso = Pick<Traspaso, 'fecha' | 'unidad' | 'origen' | 'destino' | 'monto' | 'descripcion'>;

export interface Movimiento {
  id: string;
  fecha: string; // YYYY-MM-DD
  unidad: Unidad;
  tipo: TipoMovimiento;
  categoria: string;
  monto: number;
  medio_pago: MedioPago;
  cuotas: CantidadCuotas;
  vehiculo_id: string | null;
  descripcion: string | null;
  /** Plaza (migración 009). Solo UBER puede ser SALTA; sin la migración llega TUCUMAN. */
  sede: Sede;
  created_at: string;
  /** Trazabilidad (migración 003). La completa la base; null en registros previos. */
  creado_por_email: string | null;
  updated_at: string | null;
  editado_por_email: string | null;
}

export type NuevoMovimiento = Omit<Movimiento, 'id' | 'created_at' | 'creado_por_email' | 'updated_at' | 'editado_por_email'>;

export type EstadoCuota = 'PENDIENTE' | 'COBRADA';

export interface Cuota {
  id: string;
  movimiento_id: string;
  numero: number;
  total_cuotas: number;
  monto: number;
  fecha_vencimiento: string;
  estado: EstadoCuota;
  fecha_cobro: string | null;
  /** Datos del movimiento de origen (join). */
  unidad: Unidad;
  /** Plaza del movimiento de origen (TUCUMAN si no hay migración 009). */
  sede: Sede;
  categoria: string;
  descripcion: string | null;
}

export interface Vehiculo {
  id: string;
  patente: string;
  marca: string;
  modelo: string;
  anio: number | null;
  unidad: Unidad;
  km_actual: number | null;
  service_km_proximo: number | null;
  vtv_vencimiento: string | null;
  seguro_vencimiento: string | null;
  activo: boolean;
  created_at: string;
}

export type NuevoVehiculo = Omit<Vehiculo, 'id' | 'created_at' | 'activo'>;

/** Resultado uniforme de la capa de datos: nunca lanza, siempre devuelve data o error. */
export type Result<T> = { data: T; error: null } | { data: null; error: string };
