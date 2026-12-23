import { ArrowDownLeft, ArrowUpRight, Banknote, CalendarDays, ChevronRight, PencilLine, CreditCard, Landmark, Smartphone, type LucideIcon } from 'lucide-react';
import { UnidadBadge } from '@/components/UnidadBadge';
import { formatFecha, formatMoneda } from '@/lib/format';
import { MEDIO_PAGO_LABEL, type MedioPago, type Movimiento } from '@/lib/types';
import { mostrarPatente } from '@/lib/validation';

const ICONO_MEDIO: Record<MedioPago, LucideIcon> = {
  EFECTIVO: Banknote,
  TRANSFERENCIA: Landmark,
  MERCADO_PAGO: Smartphone,
  TARJETA: CreditCard,
};

/** Fila de movimiento: unidad, signo, categoría, patente, medio y fecha, legible en 360px. */
export function MovimientoItem({
  m,
  patente,
  onAbrir,
}: {
  m: Movimiento;
  patente?: string | null;
  /** Si se pasa, la fila se vuelve tocable y abre el detalle (editar / eliminar). */
  onAbrir?: (m: Movimiento) => void;
}) {
  const ingreso = m.tipo === 'INGRESO';
  const IconoMedio = ICONO_MEDIO[m.medio_pago] ?? Banknote;

  const contenido = (
    <>
      <span
        className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${
          ingreso ? 'bg-teal-50 text-teal-700' : 'bg-orange-50 text-orange-700'
        }`}
        aria-hidden
      >
        {ingreso ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-[15px] font-semibold text-slate-900">{m.categoria}</p>
          <p
            className={`shrink-0 text-[15px] font-semibold tabular-nums ${ingreso ? 'text-teal-700' : 'text-orange-700'}`}
          >
            <span className="sr-only">{ingreso ? 'Ingreso de' : 'Egreso de'} </span>
            {ingreso ? '+' : '−'}
            {formatMoneda(m.monto)}
          </p>
        </div>

        {m.descripcion && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{m.descripcion}</p>}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
          <UnidadBadge unidad={m.unidad} sede={m.sede} />
          {patente && (
            <span className="inline-flex h-6 items-center rounded-md border border-slate-300 bg-white px-1.5 font-mono text-[11px] font-bold tracking-wider text-slate-800">
              {mostrarPatente(patente)}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <IconoMedio className="h-3.5 w-3.5" aria-hidden />
            {MEDIO_PAGO_LABEL[m.medio_pago]}
            {m.cuotas > 1 ? ` · ${m.cuotas} cuotas` : ''}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            <time dateTime={m.fecha}>{formatFecha(m.fecha)}</time>
          </span>
          {m.updated_at && (
            <span className="inline-flex items-center gap-1 text-slate-400" title="Este movimiento fue editado">
              <PencilLine className="h-3.5 w-3.5" aria-hidden /> Editado
            </span>
          )}
        </div>
      </div>
      {onAbrir && <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden />}
    </>
  );

  return (
    <li>
      {onAbrir ? (
        <button
          type="button"
          onClick={() => onAbrir(m)}
          className="flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none active:bg-slate-100 sm:px-5"
          aria-label={`${m.categoria}, ${ingreso ? 'ingreso' : 'egreso'} de ${formatMoneda(m.monto)}. Ver detalle, editar o eliminar`}
        >
          {contenido}
        </button>
      ) : (
        <div className="flex gap-3 px-4 py-3.5 sm:px-5">{contenido}</div>
      )}
    </li>
  );
}
