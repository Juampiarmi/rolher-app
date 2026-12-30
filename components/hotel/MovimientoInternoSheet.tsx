'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, Lock, Save } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { Field } from '@/components/ui';
import { guardarCierre, guardarMovimientoInterno, guardarNovedad } from '@/lib/hotelData';
import { NovedadCampos } from '@/components/hotel/NovedadCampos';
import {
  CATEGORIAS_HOTEL,
  cierreExistente,
  cierreVacio,
  claveCierre,
  claveNovedad,
  filasDesdeCierre,
  formInternoDesde,
  formInternoVacio,
  internoDesdeForm,
  MSG_CANTIDAD_OBLIGATORIA,
  recepcionistasFrecuentes,
  TURNO_RECEPCION_LABEL,
  TURNOS_RECEPCION,
  turnoPorHora,
  validarCierre,
  validarMovimientoInterno,
  type CierreForm,
  type MovimientoInterno,
  type MovimientoInternoForm,
  type Novedad,
  type TurnoRecepcion,
} from '@/lib/hotel';
import { formatMoneda, hoyISO } from '@/lib/format';
import { MEDIOS_PAGO, MEDIO_PAGO_LABEL, type MedioPago } from '@/lib/types';
import { parseMonto, sinErrores } from '@/lib/validation';

type Modo = 'CIERRE' | 'EGRESO' | 'INGRESO';
const MODOS: { v: Modo; label: string }[] = [
  { v: 'CIERRE', label: 'Cierre de turno' },
  { v: 'EGRESO', label: 'Egreso' },
  { v: 'INGRESO', label: 'Otro ingreso' },
];

const msgError = (texto: string) => (
  <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
    {texto}
  </p>
);

/** Turno de recepción en 3 botones grandes (Mañana / Tarde / Noche). */
function TurnoRecepcionPicker({
  value,
  onChange,
  error,
  opcional = false,
}: {
  value: TurnoRecepcion | '';
  onChange: (v: TurnoRecepcion | '') => void;
  error?: string;
  opcional?: boolean;
}) {
  return (
    <fieldset>
      <legend className="label">
        Turno de recepción{!opcional && <span className="ml-0.5 text-rose-500">*</span>}
        {opcional && <span className="font-normal text-slate-500"> (opcional)</span>}
      </legend>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Turno de recepción">
        {TURNOS_RECEPCION.map((t) => {
          const on = value === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(on && opcional ? '' : t)}
              className={`h-12 rounded-xl border text-base font-semibold transition ${
                on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {TURNO_RECEPCION_LABEL[t]}
            </button>
          );
        })}
      </div>
      {error && <p className="mt-1.5 text-sm text-rose-600">{error}</p>}
    </fieldset>
  );
}

/** Alta o edición en la caja interna. Todo queda Privado hasta declararlo en RolHer. */
export function MovimientoInternoSheet({
  abierto,
  editar,
  fechaInicial,
  existentes,
  novedades = [],
  avisoNovedades = null,
  onNovedad,
  onClose,
  onGuardado,
}: {
  abierto: boolean;
  editar: MovimientoInterno | null;
  fechaInicial?: string;
  /** Movimientos del mes: sugerencias (categorías, recepcionistas) y aviso de cierre duplicado. */
  existentes: readonly MovimientoInterno[];
  /** Novedades conocidas (para editar la del cierre). */
  novedades?: readonly Novedad[];
  /** Si la base no tiene la migración 008, el campo de novedad se muestra deshabilitado con este aviso. */
  avisoNovedades?: string | null;
  /** Resultado de guardar la novedad del cierre (se llama solo si hubo cambios). */
  onNovedad?: (r: { nov: Novedad | null; borrada?: string } | { error: string }) => void;
  onClose: () => void;
  onGuardado: (filas: MovimientoInterno[], nuevo: boolean) => void;
}) {
  const uid = useId();
  const id = (c: string) => `${uid}-${c}`;
  const [modo, setModo] = useState<Modo>('CIERRE');
  const [form, setForm] = useState<MovimientoInternoForm>(() => formInternoVacio(hoyISO()));
  const [cierre, setCierre] = useState<CierreForm>(() => cierreVacio(hoyISO()));
  /** El turno se preselecciona por la hora (solo para hoy); se avisa hasta que lo cambien. */
  const [turnoSugerido, setTurnoSugerido] = useState(false);
  const [novTexto, setNovTexto] = useState('');
  const [novPendiente, setNovPendiente] = useState(false);
  /** Novedad que ya tenía el cierre que se edita (por fecha + turno + recepcionista). */
  const [novOriginal, setNovOriginal] = useState<Novedad | null>(null);
  const [intento, setIntento] = useState(false);
  const [tocados, setTocados] = useState<Record<string, boolean>>({});
  const [guardando, setGuardando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    const fecha = fechaInicial ?? hoyISO();
    setModo(editar ? (editar.tipo === 'EGRESO' ? 'EGRESO' : 'INGRESO') : 'CIERRE');
    setForm(editar ? formInternoDesde(editar) : formInternoVacio(fecha));
    const sugerir = !editar && fecha === hoyISO();
    setCierre({ ...cierreVacio(fecha), turno: sugerir ? turnoPorHora(new Date().getHours()) : '' });
    setTurnoSugerido(sugerir);
    const previa =
      editar?.turno_recepcion
        ? novedades.find((n) => claveNovedad(n) === claveCierre(editar.fecha, editar.turno_recepcion!, editar.recepcionista)) ?? null
        : null;
    setNovOriginal(previa);
    setNovTexto(previa?.texto ?? '');
    setNovPendiente(previa ? previa.pendiente && !previa.resuelta_at : false);
    setIntento(false);
    setTocados({});
    setErrorServidor(null);
    // Las novedades se leen al abrir; si llegan después no se pisa lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, editar, fechaInicial]);

  const cambiarModo = (m: Modo) => {
    setModo(m);
    setIntento(false);
    setTocados({});
    // Se conserva la fecha elegida al pasar de un modo a otro.
    setForm((f) => ({ ...formInternoVacio(f.fecha, m === 'EGRESO' ? 'EGRESO' : 'INGRESO'), fecha: f.fecha }));
  };

  const esCierre = !editar && modo === 'CIERRE';
  /** Otra fila del mismo cierre que ya tiene la cantidad de turnos (al editar la fila de tarjeta). */
  const filaConCantidad = useMemo(() => {
    if (!editar || form.tipo !== 'INGRESO' || !form.turno_recepcion) return null;
    const clave = claveCierre(form.fecha, form.turno_recepcion, form.recepcionista);
    return (
      existentes.find(
        (m) => m.id !== editar.id && m.tipo === 'INGRESO' && m.turno_recepcion && m.cantidad_turnos !== null && claveCierre(m.fecha, m.turno_recepcion, m.recepcionista) === clave,
      ) ?? null
    );
  }, [editar, existentes, form.fecha, form.tipo, form.turno_recepcion, form.recepcionista]);
  const erroresForm = useMemo(() => validarMovimientoInterno(form, { cantidadEnOtraFila: Boolean(filaConCantidad) }), [form, filaConCantidad]);
  const detallesRef = useRef<HTMLDetailsElement>(null);
  /** Lleva el foco al campo de cantidad de turnos (abre "Datos de recepción" si hace falta). */
  const enfocarCantidad = (campo: string) => {
    if (detallesRef.current) detallesRef.current.open = true;
    requestAnimationFrame(() => {
      const el = document.getElementById(id(campo));
      el?.focus();
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
  const erroresCierre = useMemo(() => validarCierre(cierre), [cierre]);
  const ver = (c: string) => intento || tocados[c];
  // "Falta la cantidad" se muestra recién al intentar guardar: si apareciera al salir del campo,
  // empujaría el botón Guardar justo cuando se lo toca.
  const visible = (msg: string | undefined, c: string) => (intento || (tocados[c] && msg !== MSG_CANTIDAD_OBLIGATORIA) ? msg : undefined);
  const errF = (c: keyof MovimientoInternoForm) => (ver(c) ? visible(erroresForm[c], c) : undefined);
  const errC = (c: keyof CierreForm) => (ver(`c-${c}`) ? visible(erroresCierre[c], `c-${c}`) : undefined);
  const tocar = (c: string) => setTocados((t) => ({ ...t, [c]: true }));
  const setF = <K extends keyof MovimientoInternoForm>(k: K, v: MovimientoInternoForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setC = <K extends keyof CierreForm>(k: K, v: CierreForm[K]) => setCierre((f) => ({ ...f, [k]: v }));

  const recepcionistas = useMemo(
    () => [...new Set(existentes.map((m) => m.recepcionista).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, 'es')),
    [existentes],
  );
  const frecuentes = useMemo(() => recepcionistasFrecuentes(existentes), [existentes]);
  const sugerencias = useMemo(
    () =>
      [...new Set([...CATEGORIAS_HOTEL[form.tipo], ...existentes.filter((m) => m.tipo === form.tipo).map((m) => m.categoria)])].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [form.tipo, existentes],
  );
  const duplicado = esCierre && cierreExistente(existentes, cierre.fecha, cierre.turno);
  const totalCierre = (parseMonto(cierre.efectivo) ?? 0) + (parseMonto(cierre.tarjeta) ?? 0);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setIntento(true);
    if (guardando) return;
    setErrorServidor(null);
    if (esCierre) {
      if (!sinErrores(erroresCierre)) {
        if (erroresCierre.cantidad) enfocarCantidad('c-cant');
        return;
      }
      setGuardando(true);
      const res = await guardarCierre(filasDesdeCierre(cierre));
      setGuardando(false);
      if (res.error !== null) return setErrorServidor(res.error);
      onGuardado(res.data, true);
      if (cierre.turno && novTexto.trim() && !avisoNovedades) {
        await guardarNota({ fecha: cierre.fecha, turno_recepcion: cierre.turno, recepcionista: cierre.recepcionista });
      }
    } else {
      if (!sinErrores(erroresForm)) {
        if (erroresForm.cantidad_turnos) enfocarCantidad('cant');
        return;
      }
      setGuardando(true);
      const res = await guardarMovimientoInterno(internoDesdeForm(form), editar?.id);
      setGuardando(false);
      if (res.error !== null) return setErrorServidor(res.error);
      onGuardado([res.data], !editar);
      const d = res.data;
      const cambio = novTexto.trim() !== (novOriginal?.texto ?? '') || novPendiente !== (novOriginal ? novOriginal.pendiente && !novOriginal.resuelta_at : false);
      if (d.tipo === 'INGRESO' && d.turno_recepcion && cambio && !avisoNovedades) {
        await guardarNota({ fecha: d.fecha, turno_recepcion: d.turno_recepcion, recepcionista: d.recepcionista });
      }
    }
    onClose();
  }

  /** Guarda la novedad del cierre (crea, actualiza o borra si quedó vacía). No frena el guardado del movimiento. */
  async function guardarNota(c: { fecha: string; turno_recepcion: TurnoRecepcion; recepcionista: string | null }) {
    const clave = claveCierre(c.fecha, c.turno_recepcion, c.recepcionista);
    const existente = novedades.find((n) => claveNovedad(n) === clave);
    const res = await guardarNovedad({ ...c, texto: novTexto, pendiente: novPendiente }, existente?.id);
    if (res.error !== null) onNovedad?.({ error: `El movimiento se guardó, pero la novedad no: ${res.error}` });
    else onNovedad?.({ nov: res.data, borrada: res.data ? undefined : existente?.id });
  }

  const listaRecepcionistas = (
    <datalist id={id('recepcionistas')}>
      {recepcionistas.map((r) => (
        <option key={r} value={r} />
      ))}
    </datalist>
  );

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo={editar ? 'Editar movimiento interno' : 'Cargar en la caja interna'} bloqueado={guardando}>
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        <p className="flex items-start gap-2 rounded-xl bg-slate-100/80 px-3 py-2.5 text-sm text-slate-600">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Queda <b className="font-semibold">Privado</b>: solo lo ve el equipo del hotel hasta que lo declares en RolHer.
          </span>
        </p>

        {!editar && (
          <div role="radiogroup" aria-label="Qué vas a cargar" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {MODOS.map(({ v, label }) => {
              const on = modo === v;
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => cambiarModo(v)}
                  className={`h-11 rounded-lg px-1 text-sm font-semibold leading-tight transition ${
                    on ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        {esCierre ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Fecha" htmlFor={id('c-fecha')} error={errC('fecha')} required>
                <input
                  id={id('c-fecha')}
                  type="date"
                  value={cierre.fecha}
                  onChange={(e) => setC('fecha', e.target.value)}
                  onBlur={() => tocar('c-fecha')}
                  className={`input ${errC('fecha') ? 'input-error' : ''}`}
                />
              </Field>
              <Field label="Recepcionista" htmlFor={id('c-rec')} error={errC('recepcionista')}>
                <input
                  id={id('c-rec')}
                  list={id('recepcionistas')}
                  autoComplete="off"
                  autoCapitalize="words"
                  maxLength={40}
                  placeholder="Quién cerró la caja"
                  value={cierre.recepcionista}
                  onChange={(e) => setC('recepcionista', e.target.value)}
                  className="input"
                />
                {listaRecepcionistas}
              </Field>
            </div>
            {frecuentes.length > 0 && (
              <div className="-mt-1 flex flex-wrap gap-2" role="group" aria-label="Recepcionistas frecuentes">
                {frecuentes.map((r) => {
                  const on = cierre.recepcionista.trim().toLowerCase() === r.toLowerCase();
                  return (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setC('recepcionista', on ? '' : r)}
                      className={`chip max-w-full ${on ? 'border-gea-grafito bg-gea-grafito text-white' : 'border-gea-borde bg-gea-lino text-stone-700 hover:bg-gea-beige'}`}
                    >
                      <span className="truncate">{r}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div>
              <TurnoRecepcionPicker
                value={cierre.turno}
                onChange={(v) => {
                  setC('turno', v);
                  setTurnoSugerido(false);
                }}
                error={errC('turno')}
              />
              {turnoSugerido && cierre.turno && (
                <p className="mt-1.5 text-xs text-slate-500">Elegido según la hora actual; tocá otro si el cierre es de otro turno.</p>
              )}
            </div>
            {duplicado && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900" role="status">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                Ya hay un cierre del turno {TURNO_RECEPCION_LABEL[cierre.turno as TurnoRecepcion].toLowerCase()} para esta fecha. Si es otro, guardalo igual.
              </p>
            )}
            <div className="grid grid-cols-2 gap-4">
              <Field label="Efectivo" htmlFor={id('c-ef')} error={errC('efectivo')}>
                <input
                  id={id('c-ef')}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="$ 0"
                  value={cierre.efectivo}
                  onChange={(e) => setC('efectivo', e.target.value)}
                  onBlur={() => tocar('c-efectivo')}
                  className={`input tabular-nums ${errC('efectivo') ? 'input-error' : ''}`}
                />
              </Field>
              <Field label="Tarjeta" htmlFor={id('c-ta')} error={errC('tarjeta')}>
                <input
                  id={id('c-ta')}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="$ 0"
                  value={cierre.tarjeta}
                  onChange={(e) => setC('tarjeta', e.target.value)}
                  onBlur={() => tocar('c-tarjeta')}
                  className={`input tabular-nums ${errC('tarjeta') ? 'input-error' : ''}`}
                />
              </Field>
              <Field label="Cantidad de turnos" htmlFor={id('c-cant')} error={errC('cantidad')} required>
                <input
                  id={id('c-cant')}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(errC('cantidad'))}
                  aria-describedby={errC('cantidad') ? `${id('c-cant')}-error` : undefined}
                  min={0}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej. 12"
                  value={cierre.cantidad}
                  onChange={(e) => setC('cantidad', e.target.value)}
                  onBlur={() => tocar('c-cantidad')}
                  className={`input tabular-nums ${errC('cantidad') ? 'input-error' : ''}`}
                />
              </Field>
              <div className="flex flex-col justify-end">
                <p className="text-sm font-medium text-slate-700">Total del turno</p>
                <p className="flex h-12 items-center text-xl font-semibold tabular-nums text-emerald-700" aria-live="polite">
                  {formatMoneda(totalCierre)}
                </p>
              </div>
            </div>
            <Field label="Detalle del cierre (opcional)" htmlFor={id('c-desc')} error={errC('descripcion')} hint="Se copia al declarar en RolHer">
              <input
                id={id('c-desc')}
                maxLength={280}
                placeholder="Ej. incluye seña de la hab. 2"
                value={cierre.descripcion}
                onChange={(e) => setC('descripcion', e.target.value)}
                className="input"
              />
            </Field>
            <NovedadCampos texto={novTexto} pendiente={novPendiente} onTexto={setNovTexto} onPendiente={setNovPendiente} aviso={avisoNovedades} />
            <p className="text-xs text-slate-500">
              Se guarda como dos movimientos (efectivo y tarjeta) para declararlos por separado y que concilien con cada caja.
            </p>
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Fecha" htmlFor={id('fecha')} error={errF('fecha')} required>
                <input
                  id={id('fecha')}
                  type="date"
                  value={form.fecha}
                  onChange={(e) => setF('fecha', e.target.value)}
                  onBlur={() => tocar('fecha')}
                  className={`input ${errF('fecha') ? 'input-error' : ''}`}
                />
              </Field>
              <Field label="Monto" htmlFor={id('monto')} error={errF('monto')} required>
                <input
                  id={id('monto')}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ej. 45.000"
                  value={form.monto}
                  onChange={(e) => setF('monto', e.target.value)}
                  onBlur={() => tocar('monto')}
                  className={`input tabular-nums ${errF('monto') ? 'input-error' : ''}`}
                />
              </Field>
              <Field label="Categoría" htmlFor={id('categoria')} error={errF('categoria')} hint="Elegí una o escribí la tuya" required>
                <input
                  id={id('categoria')}
                  list={id('cats')}
                  autoComplete="off"
                  maxLength={40}
                  placeholder={form.tipo === 'INGRESO' ? 'Ej. Seña / reserva' : 'Ej. Lavandería'}
                  value={form.categoria}
                  onChange={(e) => setF('categoria', e.target.value)}
                  onBlur={() => tocar('categoria')}
                  className={`input ${errF('categoria') ? 'input-error' : ''}`}
                />
                <datalist id={id('cats')}>
                  {sugerencias.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field label="Medio de pago" htmlFor={id('medio')} required>
                <select id={id('medio')} value={form.medio_pago} onChange={(e) => setF('medio_pago', e.target.value as MedioPago)} className="input">
                  {MEDIOS_PAGO.map((m) => (
                    <option key={m} value={m}>
                      {MEDIO_PAGO_LABEL[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={form.tipo === 'EGRESO' ? 'Detalle' : 'Descripción (opcional)'} htmlFor={id('desc')} error={errF('descripcion')} className="sm:col-span-2">
                <input
                  id={id('desc')}
                  maxLength={280}
                  placeholder={form.tipo === 'EGRESO' ? 'Ej. nombre, proveedor o qué se compró' : 'Opcional'}
                  value={form.descripcion}
                  onChange={(e) => setF('descripcion', e.target.value)}
                  onBlur={() => tocar('descripcion')}
                  className="input"
                />
              </Field>
            </div>

            {/* Atajos de categoría: un toque en vez de tipear. */}
            <div className="flex flex-wrap gap-2" aria-label="Categorías frecuentes">
              {CATEGORIAS_HOTEL[form.tipo].slice(0, form.tipo === 'EGRESO' ? 6 : 4).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setF('categoria', c)}
                  className={`chip ${form.categoria === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600'}`}
                >
                  {c}
                </button>
              ))}
            </div>

            {form.tipo === 'INGRESO' && (editar?.turno_recepcion || editar?.recepcionista || modo === 'INGRESO') && (
              <details ref={detallesRef} className="rounded-xl border border-slate-200/80 bg-white/60 px-3" open={Boolean(editar?.turno_recepcion)}>
                <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-slate-700">Datos de recepción (opcional)</summary>
                <div className="space-y-4 pb-3">
                  <TurnoRecepcionPicker value={form.turno_recepcion} onChange={(v) => setF('turno_recepcion', v)} opcional />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Recepcionista" htmlFor={id('rec')} error={errF('recepcionista')}>
                      <input
                        id={id('rec')}
                        list={id('recepcionistas')}
                        autoComplete="off"
                        maxLength={40}
                        value={form.recepcionista}
                        onChange={(e) => setF('recepcionista', e.target.value)}
                        className="input"
                      />
                      {listaRecepcionistas}
                    </Field>
                    <Field
                      label="Cantidad de turnos"
                      htmlFor={id('cant')}
                      error={errF('cantidad_turnos')}
                      required={Boolean(form.turno_recepcion) && !filaConCantidad}
                      hint={filaConCantidad ? `Ya está en la fila de ${MEDIO_PAGO_LABEL[filaConCantidad.medio_pago].toLowerCase()}: ${filaConCantidad.cantidad_turnos} turnos.` : undefined}
                    >
                      <input
                        id={id('cant')}
                        aria-invalid={Boolean(errF('cantidad_turnos'))}
                        aria-describedby={errF('cantidad_turnos') ? `${id('cant')}-error` : undefined}
                        placeholder={filaConCantidad ? 'Opcional' : 'Ej. 12'}
                        inputMode="numeric"
                        autoComplete="off"
                        value={form.cantidad_turnos}
                        onChange={(e) => setF('cantidad_turnos', e.target.value)}
                        onBlur={() => tocar('cantidad_turnos')}
                        className={`input tabular-nums ${errF('cantidad_turnos') ? 'input-error' : ''}`}
                      />
                    </Field>
                  </div>
                  {form.turno_recepcion && (
                    <NovedadCampos texto={novTexto} pendiente={novPendiente} onTexto={setNovTexto} onPendiente={setNovPendiente} aviso={avisoNovedades} />
                  )}
                </div>
              </details>
            )}
          </>
        )}

        {errorServidor && msgError(errorServidor)}

        <button type="submit" disabled={guardando} className="btn-primary w-full">
          {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Save className="h-5 w-5" aria-hidden />}
          {editar ? 'Guardar cambios' : esCierre ? `Guardar cierre${totalCierre > 0 ? ` · ${formatMoneda(totalCierre)}` : ''}` : 'Guardar en la caja interna'}
        </button>
      </form>
    </Sheet>
  );
}
