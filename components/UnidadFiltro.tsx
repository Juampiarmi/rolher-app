"use client";

import { Fragment } from "react";
import { useUnidades } from "@/lib/useUnidades";
import { partirFiltroUnidad } from "@/lib/sedes";
import { PlazaChips } from "@/components/PlazaChips";

/**
 * Filtro de unidad en chips (una fila con scroll horizontal en móvil). "" = todas.
 * Con UBER elegida aparece al lado el sub-filtro de plaza (Total · Tucumán · Salta) y el
 * valor pasa a ser compuesto ("UBER:SALTA"); `sinPlazas` lo oculta (ej. en Flota).
 */
export function UnidadFiltro({
  value,
  onChange,
  excluir,
  className = "",
  sinPlazas = false,
}: {
  value: string;
  onChange: (v: string) => void;
  excluir?: readonly string[];
  /** Clases extra del contenedor (ej. anular el sangrado negativo dentro de una barra). */
  className?: string;
  sinPlazas?: boolean;
}) {
  const { unidades } = useUnidades();
  const opciones = ["", ...unidades.filter((u) => !excluir?.includes(u))];
  const base = partirFiltroUnidad(value).unidad ?? "";
  return (
    <div
      className={`-mx-4 overflow-x-auto px-4 pb-1 ${className}`}
      role="radiogroup"
      aria-label="Filtrar por unidad"
    >
      <div className="flex w-max items-center gap-2">
        {opciones.map((u) => {
          const on = base === u;
          return (
            <Fragment key={u || "todas"}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => (on && u ? undefined : onChange(u))}
                className={`chip ${
                  on
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {u || "Todas"}
              </button>
              {on && !sinPlazas && (
                <PlazaChips value={value} onChange={onChange} />
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
