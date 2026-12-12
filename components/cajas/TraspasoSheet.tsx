'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, CheckCircle2, Loader2, Trash2 } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { Field } from '@/components/ui';
import { UnidadSelect } from '@/components/UnidadSelect';
import { UnidadBadge } from '@/components/UnidadBadge';
import { deleteTraspaso, fetchTraspasos, insertTraspaso } from '@/lib/data';
import { formatFecha, formatMoneda } from '@/lib/format';
import { CAJAS, CAJA_LABEL, type Caja, type Traspaso } from '@/lib/types';
import { parseMonto, sinErrores, traspasoDesdeForm, traspasoVacio, validarTraspaso, type TraspasoForm } from '@/lib/validation';

const ATAJOS: { label: string; origen: Caja; destino: Caja }[] = [
  { label: 'Depósito al banco', origen: 'EFECTIVO', destino: 'DIGITAL' },
  { label: 'Retiro a efectivo', origen: 'DIGITAL', destino: 'EFECTIVO' },
  { label: 'Liquidación tarjeta', origen: 'TARJETA', destino: 'DIGITAL' },
];

const AYUDA_CAJA: Record<Caja, string> = {
  EFECTIVO: 'Billetes en mano',
  DIGITAL: 'Banco + Mercado Pago',
  TARJETA: 'Liquidaciones de tarjeta',
};

interface Props {
  abierto: boolean;
  onClose: () => void;
  /** Unidad sugerida (la del filtro activo). */
  unidadInicial?: string;
  /** Tras crear o eliminar un traspaso, para recargar saldos. */
  onCambio?: () => void;
}

/** Movimiento interno entre cajas: no es ingreso ni egreso, solo cambia dónde está la plata. */
export function TraspasoSheet({ abierto, onClose, unidadInicial = '', onCambio }: Props) {
  const [form, setForm] = useState<TraspasoForm>(() => traspasoVacio(unidadInicial));
  const [tocado, setTocado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [recientes, setRecientes] = useState<Traspaso[] | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);

  const errores = useMemo(() => validarTraspaso(form), [form]);
  const valido = sinErrores(errores);
  const monto = parseMonto(form.monto);

  async function cargarLista() {
    const r = await fetchTraspasos();
    if (r.error !== null) {
      setErrorLista(r.error);
      setRecientes([]);
    } else {
      setErrorLista(null);
      setRecientes(r.data.slice(0, 8));
    }
  }

  useEffect(() => {
    if (!abierto) return;
    setForm(traspasoVacio(unidadInicial));
    setTocado(false);
    setError(null);
    setExito(null);
    setBorrar(null);
    void cargarLista();
  }, [abierto, unidadInicial]);

  const set = <K extends keyof TraspasoForm>(k: K, v: TraspasoForm[K]) => {
    setExito(null);
    setForm((f) => {
      const n = { ...f, [k]: v };
      // Elegir como origen la caja que era destino las invierte (y viceversa).
      if (k === 'origen' && v === f.destino) n.destino = f.origen;
      if (k === 'destino' && v === f.origen) n.origen = f.destino;
      return n;
    });
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (!valido || guardando) return;
    setGuardando(true);
    setError(null);
    const t = traspasoDesdeForm(form);
    const r = await insertTraspaso(t);
    setGuardando(false);
    if (r.error !== null) {
      setError(r.error);
      return;
    }
    setExito(`${CAJA_LABEL[t.origen]} → ${CAJA_LABEL[t.destino]} por ${formatMoneda(t.monto)} registrado en ${t.unidad}.`);
    setForm((f) => ({ ...traspasoVacio(f.unidad), fecha: f.fecha, origen: f.origen, destino: f.destino }));
    setTocado(false);
    onCambio?.();
    void cargarLista();
  }

  async function eliminar(id: string) {
    setBorrando(true);
    const r = await deleteTraspaso(id);
    setBorrando(false);
    setBorrar(null);
    if (r.error !== null) {
      setErrorLista(r.error);
      return;
    }
    onCambio?.();
    void cargarLista();
  }

  const err = (k: keyof TraspasoForm) => (tocado ? errores[k] : undefined);

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo="Movimiento entre cajas" bloqueado={guardando || borrando}>
      <p className="mb-4 text-sm text-slate-600">
        Para depósitos, retiros o liquidaciones. <b>No es ingreso ni gasto</b>: el resultado y la caja real total no cambian,
        solo cuánto hay en cada caja.
      </p>

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Atajos">
        {ATAJOS.map((a) => {
          const on = form.origen === a.origen && form.destino === a.destino;
          return (
            <button
              key={a.label}
              type="button"
              aria-pressed={on}
              onClick={() => setForm((f) => ({ ...f, origen: a.origen, destino: a.destino }))}
              className={`chip ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'}`}
            >
              {a.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={guardar} noValidate className="space-y-4">
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[1fr_auto_1fr] sm:gap-3">
          <Field label="Sale de" htmlFor="tr-origen" hint={AYUDA_CAJA[form.origen]}>
            <select id="tr-origen" className="input" value={form.origen} onChange={(e) => set('origen', e.target.value as Caja)}>
              {CAJAS.map((c) => (
                <option key={c} value={c}>
                  {CAJA_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
          <span className="flex justify-center pt-0 text-slate-400 sm:pt-10" aria-hidden>
            <ArrowDown className="h-5 w-5 sm:hidden" />
            <ArrowRight className="hidden h-5 w-5 sm:block" />
          </span>
          <Field label="Entra a" htmlFor="tr-destino" hint={AYUDA_CAJA[form.destino]} error={err('destino')}>
            <select id="tr-destino" className="input" value={form.destino} onChange={(e) => set('destino', e.target.value as Caja)}>
              {CAJAS.map((c) => (
                <option key={c} value={c}>
                  {CAJA_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Monto (ARS)"
            htmlFor="tr-monto"
            required
            error={err('monto')}
            hint={monto && monto > 0 ? formatMoneda(monto) : 'Ej. 400000 o 400.000'}
          >
            <input
              id="tr-monto"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={form.monto}
              onChange={(e) => set('monto', e.target.value.replace(/[^\d.,]/g, ''))}
              className={`input tabular-nums ${err('monto') ? 'input-error' : ''}`}
            />
          </Field>
          <Field label="Fecha" htmlFor="tr-fecha" required error={err('fecha')}>
            <input id="tr-fecha" type="date" className="input" value={form.fecha} max="2100-12-31" onChange={(e) => set('fecha', e.target.value)} />
          </Field>
          <Field label="Unidad" htmlFor="tr-unidad" required error={err('unidad')} hint="De qué negocio es la plata">
            <UnidadSelect id="tr-unidad" value={form.unidad} onChange={(v) => set('unidad', v)} invalid={Boolean(err('unidad'))} />
          </Field>
          <Field label="Detalle (opcional)" htmlFor="tr-desc" error={err('descripcion')}>
            <input
              id="tr-desc"
              type="text"
              maxLength={280}
              placeholder="Ej. Depósito Banco Nación"
              className="input"
              value={form.descripcion}
              onChange={(e) => set('descripcion', e.target.value)}
            />
          </Field>
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </p>
        )}
        {exito && (
          <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {exito}
          </p>
        )}

        <button type="submit" disabled={guardando || (tocado && !valido)} className="btn-primary w-full">
          {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ArrowLeftRight className="h-5 w-5" aria-hidden />}
          {guardando ? 'Registrando…' : 'Registrar traspaso'}
        </button>
      </form>

      <div className="mt-6">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Últimos traspasos</h3>
        {errorLista ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">{errorLista}</p>
        ) : recientes === null ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando…
          </p>
        ) : recientes.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no hay traspasos registrados.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white/70">
            {recientes.map((t) => (
              <li key={t.id} className="px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      {CAJA_LABEL[t.origen]} → {CAJA_LABEL[t.destino]}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <UnidadBadge unidad={t.unidad} />
                      {formatFecha(t.fecha)}
                      {t.descripcion && <span className="truncate">· {t.descripcion}</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-sm font-semibold tabular-nums text-slate-900">{formatMoneda(t.monto)}</span>
                    <button
                      type="button"
                      onClick={() => setBorrar(borrar === t.id ? null : t.id)}
                      className="grid h-11 w-11 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Eliminar traspaso de ${formatMoneda(t.monto)}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {borrar === t.id && (
                  <div className="mt-2 flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-rose-800">¿Eliminar este traspaso? Los saldos vuelven a como estaban.</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setBorrar(null)} className="btn-secondary h-11 flex-1 px-4 text-sm">
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => void eliminar(t.id)}
                        disabled={borrando}
                        className="btn h-11 flex-1 bg-rose-600 px-4 text-sm text-white hover:bg-rose-700"
                      >
                        {borrando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                        Sí, eliminar
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
