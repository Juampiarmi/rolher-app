'use client';

import { useUnidades } from '@/lib/useUnidades';

/** Filtro de unidad en chips (una fila con scroll horizontal en móvil). "" = todas. */
export function UnidadFiltro({
  value,
  onChange,
  excluir,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  excluir?: readonly string[];
  /** Clases extra del contenedor (ej. anular el sangrado negativo dentro de una barra). */
  className?: string;
}) {
  const { unidades } = useUnidades();
  const opciones = ['', ...unidades.filter((u) => !excluir?.includes(u))];
  return (
    <div className={`-mx-4 overflow-x-auto px-4 pb-1 ${className}`} role="radiogroup" aria-label="Filtrar por unidad">
      <div className="flex w-max gap-2">
        {opciones.map((u) => {
          const on = value === u;
          return (
            <button
              key={u || 'todas'}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(u)}
              className={`chip ${
                on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {u || 'Todas'}
            </button>
          );
        })}
      </div>
    </div>
  );
}
