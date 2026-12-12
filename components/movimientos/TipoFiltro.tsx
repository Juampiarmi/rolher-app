'use client';

import type { FiltroTipo } from '@/lib/movimientos';

const OPCIONES: { valor: FiltroTipo; label: string; activo: string; punto: string }[] = [
  { valor: 'TODOS', label: 'Todos', activo: 'bg-slate-900 text-white shadow-card', punto: '' },
  { valor: 'INGRESO', label: 'Ingresos', activo: 'bg-teal-600 text-white shadow-card', punto: 'bg-teal-500' },
  { valor: 'EGRESO', label: 'Egresos', activo: 'bg-orange-600 text-white shadow-card', punto: 'bg-orange-500' },
];

/** Selector de tipo en 3 pestañas de igual ancho, siempre visible. */
export function TipoFiltro({ value, onChange }: { value: FiltroTipo; onChange: (v: FiltroTipo) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/60 p-1" role="radiogroup" aria-label="Tipo de movimiento">
      {OPCIONES.map((o) => {
        const on = value === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.valor)}
            className={`flex h-11 items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition ${
              on ? o.activo : 'text-slate-600 hover:bg-white/70'
            }`}
          >
            {o.punto && <span className={`h-2 w-2 rounded-full ${on ? 'bg-white' : o.punto}`} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
