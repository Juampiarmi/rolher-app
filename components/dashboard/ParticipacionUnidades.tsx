'use client';

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { ParticipacionUnidad } from '@/lib/analitica';
import { formatMoneda, formatMonedaCompacta } from '@/lib/format';
import { colorUnidad } from '@/lib/unidadesColor';

const pct = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });

interface TooltipProps {
  active?: boolean;
  payload?: { payload?: ParticipacionUnidad }[];
}

function Globo({ active, payload }: TooltipProps) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-sm shadow-card">
      <p className="mb-1 flex items-center gap-2 font-medium text-slate-900">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: colorUnidad(d.unidad) }} aria-hidden />
        {d.unidad}
      </p>
      <p className="flex justify-between gap-6 text-slate-600">
        Ingresos <span className="font-medium tabular-nums text-slate-900">{formatMoneda(d.ingresos)}</span>
      </p>
      <p className="flex justify-between gap-6 text-slate-600">
        Participación <span className="font-medium tabular-nums text-slate-900">{pct.format(d.pctIngresos)}</span>
      </p>
    </div>
  );
}

/** Anillo de participación de cada unidad en los ingresos + leyenda con % y resultado neto. */
export function ParticipacionUnidades({ datos, resaltar }: { datos: ParticipacionUnidad[]; resaltar: string | null }) {
  const conIngresos = datos.filter((d) => d.ingresos > 0);
  const total = conIngresos.reduce((s, d) => s + d.ingresos, 0);

  if (!datos.length) {
    return <p className="py-10 text-center text-sm text-slate-500">Sin movimientos en el período.</p>;
  }

  return (
    <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-2">
      <div className="relative mx-auto h-48 w-48">
        {total > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={conIngresos}
                dataKey="ingresos"
                nameKey="unidad"
                innerRadius="64%"
                outerRadius="100%"
                startAngle={90}
                endAngle={-270}
                stroke="rgb(var(--white))"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {conIngresos.map((d) => (
                  <Cell
                    key={d.unidad}
                    fill={colorUnidad(d.unidad)}
                    fillOpacity={resaltar && resaltar !== d.unidad ? 0.25 : 1}
                  />
                ))}
              </Pie>
              <Tooltip content={<Globo />} />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full rounded-full border-[18px] border-slate-100" aria-hidden />
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-slate-500">Ingresos</span>
          <span className="text-lg font-semibold tabular-nums text-slate-900">{formatMonedaCompacta(total)}</span>
        </div>
      </div>

      <table className="w-full text-sm">
        <caption className="sr-only">Participación de cada unidad en los ingresos y su resultado neto</caption>
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="pb-2 font-medium">Unidad</th>
            <th className="pb-2 text-right font-medium">Ingresos</th>
            <th className="pb-2 text-right font-medium">Neto</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {datos.map((d) => {
            const vacia = d.ingresos === 0 && d.egresos === 0;
            return (
            <tr key={d.unidad} className={resaltar && resaltar !== d.unidad ? 'opacity-50' : ''}>
              <td className="py-2 pr-2">
                <span className={`flex items-center gap-2 font-medium ${vacia ? 'text-slate-400' : 'text-slate-900'}`}>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ background: colorUnidad(d.unidad), opacity: vacia ? 0.35 : 1 }}
                    aria-hidden
                  />
                  {d.unidad}
                </span>
                <span className={`block pl-[18px] text-xs tabular-nums ${vacia ? 'text-slate-400' : 'text-slate-500'}`}>
                  {vacia ? 'Sin movimientos' : `${pct.format(d.pctIngresos)} de ingresos`}
                </span>
              </td>
              <td className={`py-2 text-right tabular-nums ${vacia ? 'text-slate-400' : 'text-slate-900'}`}>
                {vacia ? '$ 0 · 0%' : formatMonedaCompacta(d.ingresos)}
              </td>
              <td
                className={`py-2 pl-2 text-right font-medium tabular-nums ${
                  vacia ? 'text-slate-300' : d.neto < 0 ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {vacia ? '—' : formatMonedaCompacta(d.neto)}
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
