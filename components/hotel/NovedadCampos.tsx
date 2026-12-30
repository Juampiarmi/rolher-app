'use client';

import { useId } from 'react';
import { NotebookPen } from 'lucide-react';
import { NOVEDAD_MAX } from '@/lib/hotel';

/** Interruptor accesible (role="switch") de 44px de alto. */
export function SwitchPendiente({ value, onChange, disabled = false }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={disabled}
      onClick={() => onChange(!value)}
      className="group flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-1 text-left disabled:opacity-50"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-800">Dejar como pendiente</span>
        <span className="block text-xs text-slate-500">Aparece arriba de la caja hasta marcarla resuelta.</span>
      </span>
      <span
        aria-hidden
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${value ? 'bg-gea-grafito' : 'bg-slate-300'}`}
      >
        <span
          className={`absolute top-0.5 grid h-6 w-6 place-items-center rounded-full bg-white shadow transition-transform duration-200 ${value ? 'translate-x-[22px]' : 'translate-x-0.5'}`}
        >
          {value && <span className="h-2 w-2 rounded-full bg-gea-rosa" />}
        </span>
      </span>
    </button>
  );
}

/** Novedad / observación del turno: texto corto opcional + "Dejar como pendiente". */
export function NovedadCampos({
  texto,
  pendiente,
  onTexto,
  onPendiente,
  aviso,
  autoFocus = false,
}: {
  texto: string;
  pendiente: boolean;
  onTexto: (v: string) => void;
  onPendiente: (v: boolean) => void;
  /** Mensaje si la base todavía no tiene la migración 008 (el campo queda deshabilitado). */
  aviso?: string | null;
  autoFocus?: boolean;
}) {
  const uid = useId();
  const restante = NOVEDAD_MAX - texto.length;
  return (
    <div className="rounded-2xl border border-gea-borde bg-gea-lino/60 p-3">
      <label htmlFor={`${uid}-nov`} className="flex items-center gap-1.5 text-sm font-medium text-stone-700">
        <NotebookPen className="h-4 w-4 text-stone-500" aria-hidden />
        Novedad / observación del turno <span className="font-normal text-stone-500">(opcional)</span>
      </label>
      <textarea
        id={`${uid}-nov`}
        rows={2}
        maxLength={NOVEDAD_MAX}
        value={texto}
        disabled={Boolean(aviso)}
        autoFocus={autoFocus}
        onChange={(e) => onTexto(e.target.value)}
        placeholder="Ej.: Se rompió la llave de la hab. 4 · Faltó cambio"
        aria-describedby={`${uid}-ayuda`}
        className="mt-1.5 block min-h-[64px] w-full resize-y rounded-xl border border-gea-borde bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-stone-400 focus:border-gea-grafito focus:outline-none focus:ring-2 focus:ring-gea-grafito/10 disabled:bg-stone-100"
      />
      <p id={`${uid}-ayuda`} className="mt-1 text-right text-xs tabular-nums text-stone-400">
        {aviso ? <span className="block text-left text-amber-800">{aviso}</span> : restante < 60 ? `${restante} caracteres` : ''}
      </p>
      {texto.trim() && !aviso && <SwitchPendiente value={pendiente} onChange={onPendiente} />}
    </div>
  );
}
