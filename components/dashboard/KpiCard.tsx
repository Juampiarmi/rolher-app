import { ArrowDownRight, ArrowUpRight, CalendarRange, Minus, type LucideIcon } from 'lucide-react';
import { formatMoneda } from '@/lib/format';

export interface Tendencia {
  /** Variación relativa (0.12 = +12%). null = sin base de comparación. */
  valor: number | null;
  /** true si que suba es bueno (ingresos, resultado); false para egresos. */
  subirEsBueno: boolean;
  texto: string;
}

interface Props {
  label: string;
  valor: string;
  detalle?: string;
  icon: LucideIcon;
  destacado?: boolean;
  negativo?: boolean;
  tendencia?: Tendencia;
  /** Se muestra cuando no hay base de comparación (o el período no compara). */
  promedioDiario?: number;
}

const pct = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

function Promedio({ valor }: { valor: number }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-500">
      <CalendarRange className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      Promedio: <span className="font-semibold tabular-nums text-slate-700">{formatMoneda(Math.round(valor))}</span> / día
    </span>
  );
}

function Pastilla({ t, destacado }: { t: Tendencia & { valor: number }; destacado?: boolean }) {
  const plano = Math.abs(t.valor) < 0.005;
  const bueno = plano ? null : t.valor > 0 === t.subirEsBueno;
  const Icono = plano ? Minus : t.valor > 0 ? ArrowUpRight : ArrowDownRight;
  const tono =
    bueno === null
      ? 'bg-slate-100 text-slate-600'
      : bueno
        ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
        : 'bg-rose-50 text-rose-700 ring-rose-200';
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold ring-1 ring-inset ring-transparent ${tono}`}>
        <Icono className="h-3.5 w-3.5" aria-hidden />
        {pct.format(t.valor)}
        <span className="sr-only">{bueno === null ? '(sin cambios)' : bueno ? '(mejora)' : '(empeora)'}</span>
      </span>
      <span className={destacado ? 'text-slate-400' : 'text-slate-500'}>{t.texto}</span>
    </span>
  );
}

export function KpiCard({ label, valor, detalle, icon: Icon, destacado, negativo, tendencia, promedioDiario }: Props) {
  const conBase = tendencia && tendencia.valor !== null ? { ...tendencia, valor: tendencia.valor } : null;
  return (
    <div
      className={`card-interactiva flex flex-col p-4 ${
        destacado ? 'border-slate-900 bg-gradient-to-br from-slate-900 to-slate-800 text-white hover:border-slate-900' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={`text-sm font-medium ${destacado ? 'text-slate-300' : 'text-slate-500'}`}>{label}</p>
        <span className={`grid h-8 w-8 place-items-center rounded-lg ${destacado ? 'bg-white/10' : 'bg-slate-100'}`}>
          <Icon className={`h-4 w-4 ${destacado ? 'text-slate-200' : 'text-slate-500'}`} aria-hidden />
        </span>
      </div>
      <p
        className={`mt-2 truncate text-[26px] font-semibold leading-tight tracking-tight tabular-nums ${
          negativo ? (destacado ? 'text-rose-300' : 'text-rose-600') : ''
        }`}
      >
        {valor}
      </p>
      <div className="mt-auto space-y-1 pt-2">
        {conBase ? (
          <Pastilla t={conBase} destacado={destacado} />
        ) : promedioDiario !== undefined ? (
          <Promedio valor={promedioDiario} />
        ) : null}
        {detalle && <p className={`text-xs ${destacado ? 'text-slate-400' : 'text-slate-500'}`}>{detalle}</p>}
      </div>
    </div>
  );
}
