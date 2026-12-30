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
  /** Tarjeta protagonista oscura (Resultado neto). */
  destacado?: boolean;
  /** Borde y fondo con un tinte de acento, sin competir con la protagonista. */
  acento?: boolean;
  /** Colorea el monto: ingresos en verde, egresos en naranja. */
  tono?: 'ingreso' | 'egreso';
  negativo?: boolean;
  tendencia?: Tendencia;
  /** Se muestra cuando no hay base de comparación (o el período no compara). */
  promedioDiario?: number;
}

const pct = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

function Promedio({ valor, destacado }: { valor: number; destacado?: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 text-xs ${destacado ? 'text-[color:var(--hero-tenue)]' : 'text-slate-500'}`}>
      <CalendarRange className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
      Promedio: <span className={`font-semibold tabular-nums ${destacado ? 'text-[color:var(--hero-suave)]' : 'text-slate-700'}`}>{formatMoneda(Math.round(valor))}</span> / día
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
      <span className={destacado ? 'text-[color:var(--hero-tenue)]' : 'text-slate-500'}>{t.texto}</span>
    </span>
  );
}

export function KpiCard({ label, valor, detalle, icon: Icon, destacado, acento, tono, negativo, tendencia, promedioDiario }: Props) {
  const conBase = tendencia && tendencia.valor !== null ? { ...tendencia, valor: tendencia.valor } : null;
  const colorMonto = negativo
    ? destacado
      ? 'text-[color:var(--hero-negativo)]'
      : 'text-rose-600'
    : tono === 'ingreso'
      ? 'text-teal-700'
      : tono === 'egreso'
        ? 'text-orange-700'
        : '';
  return (
    <div
      className={`card-interactiva flex flex-col p-4 ${destacado ? 'tarjeta-hero' : ''} ${
        acento && !destacado ? 'border-teal-200/80 bg-gradient-to-br from-white to-teal-50/60' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={`text-sm font-medium ${destacado ? 'text-[color:var(--hero-suave)]' : 'text-slate-500'}`}>{label}</p>
        <span
          className={
            destacado
              ? 'grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[color:var(--hero-icono)] text-[color:var(--hero-suave)] ring-1 ring-inset ring-white/10'
              : `icono-caja h-9 w-9 ${tono === 'ingreso' ? 'text-teal-700' : tono === 'egreso' ? 'text-orange-700' : ''}`
          }
        >
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      </div>
      <p className={`mt-2 truncate font-display text-[26px] font-semibold leading-tight tracking-tight tabular-nums ${colorMonto}`}>{valor}</p>
      <div className="mt-auto space-y-1 pt-2">
        {conBase ? (
          <Pastilla t={conBase} destacado={destacado} />
        ) : promedioDiario !== undefined ? (
          <Promedio valor={promedioDiario} destacado={destacado} />
        ) : null}
        {detalle && <p className={`text-xs ${destacado ? 'text-[color:var(--hero-tenue)]' : 'text-slate-500'}`}>{detalle}</p>}
      </div>
    </div>
  );
}
