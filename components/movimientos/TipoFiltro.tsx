'use client';

import type { FiltroTipo } from '@/lib/movimientos';

const OPCIONES: { valor: FiltroTipo; label: string; fondo: string; punto: string }[] = [
  { valor: 'TODOS', label: 'Todos', fondo: 'bg-slate-900', punto: '' },
  { valor: 'INGRESO', label: 'Ingresos', fondo: 'bg-teal-600', punto: 'bg-teal-500' },
  { valor: 'EGRESO', label: 'Egresos', fondo: 'bg-orange-600', punto: 'bg-orange-500' },
];

/**
 * Selector de tipo en 3 pestañas de igual ancho, siempre visible. La pastilla elegida se desliza
 * entre opciones (transform, 200ms) y cambia de color: gris, verde o naranja.
 */
export function TipoFiltro({ value, onChange }: { value: FiltroTipo; onChange: (v: FiltroTipo) => void }) {
  const i = Math.max(0, OPCIONES.findIndex((o) => o.valor === value));
  const activa = OPCIONES[i] ?? OPCIONES[0]!;
  return (
    <div className="relative grid grid-cols-3 gap-1 rounded-xl bg-slate-200/60 p-1" role="radiogroup" aria-label="Tipo de movimiento">
      <span
        aria-hidden
        className={`pointer-events-none absolute bottom-1 left-1 top-1 rounded-lg shadow-card transition-[transform,background-color] duration-200 ease-out ${activa.fondo}`}
        style={{ width: 'calc((100% - 1rem) / 3)', transform: `translateX(calc(${i} * (100% + 0.25rem)))` }}
      />
      {OPCIONES.map((o) => {
        const on = value === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.valor)}
            className={`relative z-[1] flex h-11 items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition-colors duration-200 active:scale-[0.97] ${
              on ? 'text-white' : 'text-slate-600 hover:bg-white/50'
            }`}
          >
            {o.punto && <span className={`h-2 w-2 rounded-full transition-colors duration-200 ${on ? 'bg-white' : o.punto}`} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
