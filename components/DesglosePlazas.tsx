import { MapPin } from 'lucide-react';
import { formatMoneda } from '@/lib/format';
import { SEDE_LABEL, type Sede } from '@/lib/sedes';

export interface FilaPlaza {
  sede: Sede;
  ingresos: number;
  egresos: number;
  resultado: number;
  cantidad: number;
}

/** Ingresos, egresos y neto de UBER por plaza, uno al lado del otro (apilados en el celular). */
export function DesglosePlazas({
  filas,
  etiquetaEgresos = 'Egresos',
  etiquetaNeto = 'Neto',
  className = '',
}: {
  filas: readonly FilaPlaza[];
  etiquetaEgresos?: string;
  etiquetaNeto?: string;
  className?: string;
}) {
  return (
    <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${className}`}>
      {filas.map((p) => (
        <section key={p.sede} aria-label={`UBER ${SEDE_LABEL[p.sede]}`} className="min-w-0 rounded-xl border border-slate-200/80 bg-white/70 p-3">
          <p className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-slate-400" aria-hidden />
              UBER {SEDE_LABEL[p.sede]}
            </span>
            <span className="text-xs font-normal tabular-nums text-slate-500">
              {p.cantidad} {p.cantidad === 1 ? 'mov.' : 'movs.'}
            </span>
          </p>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {[
              { l: 'Ingresos', v: p.ingresos, c: 'text-teal-700' },
              { l: etiquetaEgresos, v: p.egresos, c: 'text-orange-700' },
              { l: etiquetaNeto, v: p.resultado, c: p.resultado < 0 ? 'text-rose-600' : 'text-slate-900' },
            ].map((x) => (
              <div key={x.l} className="min-w-0">
                <dt className="truncate text-xs text-slate-500">{x.l}</dt>
                <dd className={`truncate text-sm font-semibold tabular-nums sm:text-base ${x.c}`}>{formatMoneda(x.v)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
