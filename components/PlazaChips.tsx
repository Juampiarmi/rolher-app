'use client';

import { useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import { SEDE_LABEL, SEDES, UNIDAD_CON_SEDE, filtroSede, partirFiltroUnidad } from '@/lib/sedes';

/**
 * Sub-filtro de plaza para UBER: Total · Tucumán · Salta. Trabaja sobre el filtro de
 * unidad compuesto ("UBER" | "UBER:TUCUMAN" | "UBER:SALTA"). Solo se muestra con UBER elegida.
 */
export function PlazaChips({ value, onChange, className = '' }: { value: string; onChange: (v: string) => void; className?: string }) {
  const { unidad, sede } = partirFiltroUnidad(value);
  const ref = useRef<HTMLDivElement>(null);
  const visible = unidad === UNIDAD_CON_SEDE;
  // En el celular la fila de chips se desliza: al aparecer, se trae a la vista (solo en horizontal).
  useEffect(() => {
    const el = ref.current;
    const fila = el?.closest('.overflow-x-auto');
    if (!el || !fila) return;
    const a = el.getBoundingClientRect();
    const f = fila.getBoundingClientRect();
    if (a.right > f.right) fila.scrollBy({ left: a.right - f.right + 16, behavior: 'smooth' });
  }, [visible]);
  if (!visible) return null;
  const opciones: { v: string; label: string; on: boolean }[] = [
    { v: UNIDAD_CON_SEDE, label: 'Total', on: sede === null },
    ...SEDES.map((s) => ({ v: filtroSede(s), label: SEDE_LABEL[s], on: sede === s })),
  ];
  return (
    <div ref={ref} className={`flex shrink-0 items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/90 p-0.5 ${className}`} role="radiogroup" aria-label="Plaza de UBER">
      <MapPin className="ml-2 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      {opciones.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={o.on}
          onClick={() => onChange(o.v)}
          className={`inline-flex h-10 shrink-0 items-center rounded-full px-3.5 text-sm font-medium transition duration-200 ease-out active:scale-[0.96] ${
            o.on ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
