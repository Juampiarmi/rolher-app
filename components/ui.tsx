import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className = '',
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={htmlFor} className="label">
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="mt-1.5 text-sm text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-sm text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

type FormaCarga = 'lista' | 'kpis' | 'tarjetas' | 'gea';

/**
 * Carga con esqueletos vidriados (en vez de un "Cargando…" suelto). El texto queda para lectores
 * de pantalla. `forma` imita lo que va a aparecer: indicadores, lista, tarjetas de flota o la caja de GEA.
 */
export function LoadingState({ texto = 'Cargando…', forma = 'lista' }: { texto?: string; forma?: FormaCarga }) {
  const vidrio = forma === 'gea' ? 'rounded-2xl border border-vidrio/70 bg-white/60 backdrop-blur-md' : 'card';
  return (
    <div role="status" aria-live="polite" className="animate-[fade_.3s_ease-out] space-y-4 py-2">
      <span className="sr-only">{texto}</span>
      {(forma === 'kpis' || forma === 'gea') && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${vidrio} p-4 ${forma === 'gea' && i === 0 ? 'col-span-2 lg:col-span-2' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="esqueleto h-3.5 w-24" />
                <span className="esqueleto h-9 w-9 rounded-xl" />
              </div>
              <span className="esqueleto mt-3 block h-7 w-32" />
              <span className="esqueleto mt-3 block h-3 w-20" />
            </div>
          ))}
        </div>
      )}
      {forma === 'tarjetas' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="card space-y-3 p-4">
              <span className="esqueleto block h-9 w-28 rounded-md" />
              <span className="esqueleto block h-4 w-40" />
              <span className="esqueleto block h-20 w-full rounded-xl" />
              <span className="esqueleto block h-4 w-full" />
              <span className="esqueleto block h-4 w-3/4" />
            </div>
          ))}
        </div>
      ) : (
        <div className={`${vidrio} divide-y divide-slate-100 overflow-hidden`} aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 p-4">
              <span className="esqueleto h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <span className="esqueleto block h-3.5 w-2/5" />
                <span className="esqueleto block h-3 w-3/5" />
              </div>
              <span className="esqueleto h-4 w-20" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ErrorState({ mensaje, onRetry }: { mensaje: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-start gap-3 border-rose-200 bg-rose-50/60 p-4 sm:flex-row sm:items-center">
      <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden />
      <p className="flex-1 text-sm text-rose-800">{mensaje}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary h-11 px-4 text-sm">
          <RefreshCw className="h-4 w-4" aria-hidden /> Reintentar
        </button>
      )}
    </div>
  );
}

export function EmptyState({ titulo, texto, action }: { titulo: string; texto?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="icono-caja mb-3 h-12 w-12 rounded-2xl text-slate-400">
        <Inbox className="h-6 w-6" aria-hidden />
      </div>
      <p className="font-medium text-slate-900">{titulo}</p>
      {texto && <p className="mt-1 max-w-sm text-sm text-slate-500">{texto}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const TONOS = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200',
} as const;

export type Tono = keyof typeof TONOS;

export function Badge({ tono = 'slate', children }: { tono?: Tono; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONOS[tono]}`}>
      {children}
    </span>
  );
}
