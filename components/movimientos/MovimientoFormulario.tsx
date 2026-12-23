'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Lock, Save } from 'lucide-react';
import { Field } from '@/components/ui';
import { UnidadSelect } from '@/components/UnidadSelect';
import { VehiculoCombobox } from '@/components/VehiculoCombobox';
import { formatMoneda } from '@/lib/format';
import { useCategorias } from '@/lib/useCategorias';
import { SEDE_DEFAULT, SEDE_LABEL, SEDES, tieneSede } from '@/lib/sedes';
import {
  CATEGORIA_RETIRO,
  CATEGORIAS_SUGERIDAS,
  MEDIOS_PAGO,
  MEDIO_PAGO_LABEL,
  type CantidadCuotas,
  type MedioPago,
  type NuevoMovimiento,
  type TipoMovimiento,
  type Vehiculo,
  UNIDAD_ESTRUCTURA,
} from '@/lib/types';
import {
  admiteVehiculo,
  movimientoDesdeForm,
  parseMonto,
  sinErrores,
  validarMovimiento,
  type MovimientoForm,
} from '@/lib/validation';

type Campo = keyof MovimientoForm;

interface Props {
  inicial: MovimientoForm;
  vehiculos: Vehiculo[];
  vehiculosCargando?: boolean;
  vehiculosError?: string | null;
  /** Guarda el payload validado. Devuelve un mensaje de error o null si salió bien. */
  onGuardar: (payload: NuevoMovimiento) => Promise<string | null>;
  /** Mensaje de éxito a mostrar (o null para no mostrar nada). */
  mensajeExito?: (payload: NuevoMovimiento) => string | null;
  /** Estado del formulario tras guardar con éxito (null/undefined = conservar). */
  trasGuardar?: (form: MovimientoForm) => MovimientoForm | null;
  textoGuardar?: string;
  onCancelar?: () => void;
  /** Bloquea tipo, fecha, monto, medio y cuotas (venta con cuotas ya cobradas). */
  bloquearFinanciero?: boolean;
  /** Deshabilita "Guardar" hasta que haya algún cambio respecto de `inicial` (modo edición). */
  requiereCambios?: boolean;
  /** Prefijo de ids para poder tener dos formularios en la misma página. */
  idPrefix?: string;
}

/** Formulario de movimiento compartido por Carga Rápida y la edición: misma validación en ambos. */
export function MovimientoFormulario({
  inicial,
  vehiculos,
  vehiculosCargando = false,
  vehiculosError = null,
  onGuardar,
  mensajeExito,
  trasGuardar,
  textoGuardar = 'Guardar',
  onCancelar,
  bloquearFinanciero = false,
  requiereCambios = false,
  idPrefix = '',
}: Props) {
  const [form, setForm] = useState<MovimientoForm>(inicial);
  const [tocados, setTocados] = useState<Partial<Record<Campo, boolean>>>({});
  const [guardando, setGuardando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const id = (campo: string) => `${idPrefix}${campo}`;

  const errores = useMemo(() => validarMovimiento(form), [form]);
  const valido = sinErrores(errores);
  const sinCambios = requiereCambios && JSON.stringify(form) === JSON.stringify(inicial);
  const admiteCuotas = form.tipo === 'INGRESO' && form.medio_pago === 'TARJETA';
  const montoNum = parseMonto(form.monto);
  const vehiculoHabilitado = admiteVehiculo(form.tipo, form.unidad, form.categoria);
  // Solo los vehículos de la unidad elegida (más el ya asignado, por si cambió de unidad).
  const vehiculosUnidad = useMemo(
    () => vehiculos.filter((v) => !form.unidad || v.unidad === form.unidad || v.id === form.vehiculo_id),
    [vehiculos, form.unidad, form.vehiculo_id],
  );
  const esRetiroSocio = form.tipo === 'EGRESO' && form.categoria === CATEGORIA_RETIRO;
  const { activas } = useCategorias();
  const categorias = useMemo(() => {
    const todas = activas[form.tipo];
    // Las sugeridas para la unidad (p. ej. UBER: Viajes y Reintegro GNC) van primero.
    const sugeridas = (CATEGORIAS_SUGERIDAS[form.unidad.trim().toUpperCase()]?.[form.tipo] ?? []).filter((c) => todas.includes(c));
    const base = sugeridas.length ? [...sugeridas, ...todas.filter((c) => !sugeridas.includes(c))] : todas;
    // Una categoría histórica que ya no está en la lista se conserva al editar.
    return form.categoria && !base.includes(form.categoria) ? [form.categoria, ...base] : base;
  }, [activas, form.tipo, form.categoria, form.unidad]);
  const ayudaVehiculo = vehiculosError
    ? 'No se pudo cargar la flota'
    : !form.unidad
      ? 'Elegí primero la unidad'
      : esRetiroSocio
        ? 'Retiro personal de un socio: no se asigna a vehículos'
        : form.unidad === UNIDAD_ESTRUCTURA
        ? 'ESTRUCTURA es gasto compartido: no se asigna a vehículos'
        : !vehiculoHabilitado
          ? 'Solo los ingresos de UBER o TRY se vinculan a una patente'
          : form.tipo === 'INGRESO'
            ? 'Suma a los ingresos generados por la patente'
            : 'Suma a los gastos acumulados de la patente';

  const set = <K extends Campo>(campo: K, valor: MovimientoForm[K]) => {
    setExito(null);
    setForm((f) => {
      const next = { ...f, [campo]: valor };
      // Coherencia de dependencias: categoría por tipo y cuotas solo en ingreso con tarjeta.
      if (campo === 'tipo') next.categoria = '';
      if (!(next.tipo === 'INGRESO' && next.medio_pago === 'TARJETA')) next.cuotas = 1;
      // La patente solo se conserva si la combinación tipo/unidad la admite.
      if (!admiteVehiculo(next.tipo, next.unidad, next.categoria)) next.vehiculo_id = '';
      // La plaza solo aplica a UBER: cualquier otra unidad vuelve a Tucumán.
      if (!tieneSede(next.unidad)) next.sede = SEDE_DEFAULT;
      // Si cambió la unidad y la patente elegida es de otra unidad, se descarta.
      if (campo === 'unidad' && next.vehiculo_id) {
        const v = vehiculos.find((x) => x.id === next.vehiculo_id);
        if (v && v.unidad !== next.unidad) next.vehiculo_id = '';
      }
      return next;
    });
  };
  const tocar = (campo: Campo) => setTocados((t) => ({ ...t, [campo]: true }));
  const err = (campo: Campo) => (tocados[campo] ? errores[campo] : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!valido || guardando || sinCambios) {
      setTocados({ unidad: true, fecha: true, categoria: true, monto: true, cuotas: true, vehiculo_id: true, descripcion: true });
      return;
    }
    setGuardando(true);
    setErrorServidor(null);
    const payload = movimientoDesdeForm(form);
    const error = await onGuardar(payload);
    setGuardando(false);
    if (error) {
      setErrorServidor(error);
      return;
    }
    setExito(mensajeExito?.(payload) ?? null);
    const siguiente = trasGuardar?.(form);
    if (siguiente) {
      setForm(siguiente);
      setTocados({});
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {/* Tipo de movimiento */}
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Tipo de movimiento">
        {(['INGRESO', 'EGRESO'] as TipoMovimiento[]).map((t) => {
          const on = form.tipo === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => set('tipo', t)}
              disabled={bloquearFinanciero && !on}
              className={`h-11 rounded-lg text-base font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                on ? 'bg-white text-slate-900 shadow-card' : 'text-slate-500'
              }`}
            >
              {t === 'INGRESO' ? 'Ingreso' : 'Egreso'}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Unidad" htmlFor={id('unidad')} required error={err('unidad')}>
          <UnidadSelect
            id={id('unidad')}
            value={form.unidad}
            onChange={(v) => {
              set('unidad', v);
              tocar('unidad');
            }}
            invalid={Boolean(err('unidad'))}
          />
          {tieneSede(form.unidad) && (
            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Plaza de UBER">
              {SEDES.map((s) => {
                const on = form.sede === s;
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set('sede', s)}
                    className={`h-11 rounded-lg text-sm font-semibold transition ${on ? 'bg-white text-slate-900 shadow-card' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    {SEDE_LABEL[s]}
                  </button>
                );
              })}
            </div>
          )}
        </Field>

        <Field label="Fecha" htmlFor={id('fecha')} required error={err('fecha')}>
          <input
            id={id('fecha')}
            type="date"
            value={form.fecha}
            disabled={bloquearFinanciero}
            max="2100-12-31"
            onChange={(e) => set('fecha', e.target.value)}
            onBlur={() => tocar('fecha')}
            aria-invalid={Boolean(err('fecha')) || undefined}
            className={`input ${err('fecha') ? 'input-error' : ''}`}
          />
        </Field>

        <Field label="Categoría" htmlFor={id('categoria')} required error={err('categoria')}>
          <select
            id={id('categoria')}
            value={form.categoria}
            onChange={(e) => {
              set('categoria', e.target.value);
              tocar('categoria');
            }}
            aria-invalid={Boolean(err('categoria')) || undefined}
            className={`input ${err('categoria') ? 'input-error' : ''}`}
          >
            <option value="" disabled>
              Elegí una categoría
            </option>
            {categorias.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Monto (ARS)"
          htmlFor={id('monto')}
          required
          error={err('monto')}
          hint={montoNum && montoNum > 0 ? formatMoneda(montoNum) : 'Ej. 15000 o 15.000,50'}
        >
          <input
            id={id('monto')}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={form.monto}
            disabled={bloquearFinanciero}
            onChange={(e) => set('monto', e.target.value.replace(/[^\d.,]/g, ''))}
            onBlur={() => tocar('monto')}
            aria-invalid={Boolean(err('monto')) || undefined}
            className={`input tabular-nums ${err('monto') ? 'input-error' : ''}`}
          />
        </Field>

        <Field label="Medio de pago" htmlFor={id('medio_pago')} required>
          <select
            id={id('medio_pago')}
            value={form.medio_pago}
            disabled={bloquearFinanciero}
            onChange={(e) => set('medio_pago', e.target.value as MedioPago)}
            className="input"
          >
            {MEDIOS_PAGO.map((m) => (
              <option key={m} value={m}>
                {MEDIO_PAGO_LABEL[m]}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Cuotas"
          htmlFor={id('cuotas')}
          error={err('cuotas')}
          hint={admiteCuotas ? 'Se genera el plan de cobro automáticamente' : 'Solo ingresos con tarjeta'}
        >
          <select
            id={id('cuotas')}
            value={form.cuotas}
            disabled={!admiteCuotas || bloquearFinanciero}
            onChange={(e) => {
              set('cuotas', Number(e.target.value) as CantidadCuotas);
              tocar('cuotas');
            }}
            className="input"
          >
            <option value={1}>Un pago</option>
            <option value={3}>3 cuotas</option>
            <option value={6}>6 cuotas</option>
          </select>
        </Field>

        <Field
          label="Patente (opcional)"
          htmlFor={id('vehiculo')}
          hint={ayudaVehiculo}
          error={err('vehiculo_id')}
          className="sm:col-span-2"
        >
          <VehiculoCombobox
            id={id('vehiculo')}
            value={form.vehiculo_id}
            onChange={(v) => set('vehiculo_id', v)}
            onBlur={() => tocar('vehiculo_id')}
            vehiculos={vehiculosUnidad}
            etiquetaVacia="Sin patente / General"
            unidad={form.unidad || undefined}
            disabled={!vehiculoHabilitado || vehiculosCargando || Boolean(vehiculosError)}
            invalido={Boolean(err('vehiculo_id'))}
            describedBy={err('vehiculo_id') ? `${id('vehiculo')}-error` : undefined}
          />
        </Field>

        <Field
          label="Descripción (opcional)"
          htmlFor={id('descripcion')}
          error={err('descripcion')}
          className="sm:col-span-2"
        >
          <input
            id={id('descripcion')}
            type="text"
            maxLength={280}
            placeholder="Ej. Carga de nafta YPF"
            value={form.descripcion}
            onChange={(e) => set('descripcion', e.target.value)}
            onBlur={() => tocar('descripcion')}
            className="input"
          />
        </Field>
      </div>

      {bloquearFinanciero && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Esta venta ya tiene cuotas cobradas: tipo, fecha, monto, medio de pago y cuotas quedan bloqueados para no romper el plan de cobro.
        </p>
      )}

      {errorServidor && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorServidor}
        </p>
      )}
      {exito && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {exito}
        </p>
      )}

      <div className={onCancelar ? 'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end' : ''}>
        {onCancelar && (
          <button type="button" onClick={onCancelar} disabled={guardando} className="btn-secondary w-full sm:w-auto">
            Cancelar
          </button>
        )}
        <button type="submit" disabled={!valido || guardando || sinCambios} className={`btn-primary w-full ${onCancelar ? 'sm:w-auto' : ''}`}>
          {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Save className="h-5 w-5" aria-hidden />}
          {guardando ? 'Guardando…' : textoGuardar}
        </button>
      </div>
      {!valido ? (
        <p className="-mt-2 text-center text-xs text-slate-500">
          Completá unidad, fecha, categoría y un monto mayor a 0 para habilitar el guardado.
        </p>
      ) : sinCambios ? (
        <p className="-mt-2 text-center text-xs text-slate-500">Todavía no modificaste ningún dato.</p>
      ) : null}
    </form>
  );
}
