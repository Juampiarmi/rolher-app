import type { CategoriaGasto } from '@/lib/analitica';
import { formatMoneda } from '@/lib/format';

const pct = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });

/** Top categorías de egresos con barras de progreso (% del gasto total del período). */
export function TopEgresos({ top, total, resto }: { top: CategoriaGasto[]; total: number; resto: number }) {
  if (!top.length) {
    return <p className="py-10 text-center text-sm text-slate-500">Sin egresos en el período.</p>;
  }
  return (
    <div>
      <ol className="space-y-3.5">
        {top.map((c, i) => (
          <li key={c.categoria}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="w-4 shrink-0 text-xs font-semibold tabular-nums text-slate-400">{i + 1}</span>
                <span className="truncate font-medium text-slate-900">{c.categoria}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold text-slate-900">{formatMoneda(c.monto)}</span>
                <span className="ml-2 inline-block w-12 text-right text-xs text-slate-500">{pct.format(c.pct)}</span>
              </span>
            </div>
            <div
              className="ml-6 h-2 overflow-hidden rounded-full bg-slate-100"
              role="meter"
              aria-label={`${c.categoria}: ${pct.format(c.pct)} del gasto`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(c.pct * 100)}
            >
              <div
                className="h-full rounded-full bg-egreso transition-[width] duration-500 ease-out"
                style={{ width: `${Math.max(c.pct * 100, 1.5)}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 flex justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span>{resto > 0 ? `Otras categorías: ${formatMoneda(resto)}` : 'Sin otras categorías'}</span>
        <span className="tabular-nums">
          Total egresos <span className="font-semibold text-slate-900">{formatMoneda(total)}</span>
        </span>
      </p>
    </div>
  );
}
