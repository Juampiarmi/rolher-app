'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, ChevronLeft, ChevronRight, PlusCircle } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';
import { MovimientoItem } from '@/components/movimientos/MovimientoItem';
import { DIA_VACIO, etiquetaDiaLarga, etiquetaMesLarga, grillaMes, moverMes, sumarDias, totalesPorDia } from '@/lib/almanaque';
import { formatMoneda, formatMonedaCompacta, hoyISO } from '@/lib/format';
import type { Movimiento } from '@/lib/types';

const DIAS_SEMANA = [
  ['L', 'Lunes'],
  ['M', 'Martes'],
  ['M', 'Miércoles'],
  ['J', 'Jueves'],
  ['V', 'Viernes'],
  ['S', 'Sábado'],
  ['D', 'Domingo'],
] as const;

const CLAVE_MES = 'rolher:almanaque-mes';

interface Props {
  /** Movimientos ya filtrados (unidad, tipo, medio, categoría, patente, búsqueda); el período lo da el mes. */
  movs: Movimiento[];
  patentes: Map<string, string>;
  onAbrir: (m: Movimiento) => void;
}

/** Calendario mensual con indicadores de ingresos/egresos por día y detalle del día elegido. */
export function Almanaque({ movs, patentes, onAbrir }: Props) {
  const hoy = hoyISO();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [dia, setDia] = useState<string>(hoy);

  useEffect(() => {
    try {
      const guardado = sessionStorage.getItem(CLAVE_MES);
      if (guardado && /^\d{4}-\d{2}$/.test(guardado)) {
        setMes(guardado);
        if (!hoy.startsWith(guardado)) setDia(`${guardado}-01`);
      }
    } catch {
      /* sin storage */
    }
  }, [hoy]);

  const irA = (nuevo: string, diaNuevo?: string) => {
    setMes(nuevo);
    setDia(diaNuevo ?? (hoy.startsWith(nuevo) ? hoy : `${nuevo}-01`));
    try {
      sessionStorage.setItem(CLAVE_MES, nuevo);
    } catch {
      /* ignorado */
    }
  };

  const celdas = useMemo(() => grillaMes(mes), [mes]);
  const porDia = useMemo(() => totalesPorDia(movs, mes), [movs, mes]);
  const totalMes = useMemo(() => sumarDias(porDia.values()), [porDia]);
  const delDia = useMemo(
    () => movs.filter((m) => m.fecha === dia).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    [movs, dia],
  );
  const rd = porDia.get(dia) ?? DIA_VACIO;
  // Escala sutil de intensidad: la barra del día más movido del mes llena el ancho.
  const maxDia = useMemo(() => Math.max(1, ...[...porDia.values()].map((d) => Math.max(d.ingresos, d.egresos))), [porDia]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <Card className="p-2 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2 px-1 pt-1 sm:p-0">
          <button
            type="button"
            onClick={() => irA(moverMes(mes, -1))}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200/80 text-slate-600 hover:bg-slate-50"
            aria-label="Mes anterior"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 text-center">
            <h2 className="text-base font-semibold" aria-live="polite">
              {etiquetaMesLarga(mes)}
            </h2>
            {!hoy.startsWith(mes) && (
              <button type="button" onClick={() => irA(hoy.slice(0, 7), hoy)} className="-my-1.5 inline-flex h-11 items-center gap-1 px-2 text-xs font-medium text-teal-700">
                <CalendarCheck className="h-3.5 w-3.5" aria-hidden /> Volver a hoy
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => irA(moverMes(mes, 1))}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200/80 text-slate-600 hover:bg-slate-50"
            aria-label="Mes siguiente"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-0.5 sm:gap-1" role="grid" aria-label={`Almanaque de ${etiquetaMesLarga(mes)}`}>
          {DIAS_SEMANA.map(([c, nombre], i) => (
            <div key={i} role="columnheader" aria-label={nombre} className="pb-1 text-center text-xs font-semibold text-slate-400">
              {c}
            </div>
          ))}
          {celdas.map((iso, i) => {
            if (!iso) return <div key={`v${i}`} aria-hidden />;
            const r = porDia.get(iso);
            const sel = iso === dia;
            const esHoy = iso === hoy;
            const etiqueta = `${etiquetaDiaLarga(iso)}: ${
              r ? `${r.cantidad} movimiento${r.cantidad === 1 ? '' : 's'}, ingresos ${formatMoneda(r.ingresos)}, egresos ${formatMoneda(r.egresos)}` : 'sin movimientos'
            }`;
            return (
              <button
                key={iso}
                type="button"
                role="gridcell"
                aria-selected={sel}
                aria-label={etiqueta}
                onClick={() => setDia(iso)}
                className={`flex min-h-[52px] flex-col items-stretch justify-between rounded-xl border p-1 text-left transition sm:min-h-[72px] sm:p-1.5 ${
                  sel
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                    : r
                      ? 'border-slate-200/80 bg-white hover:border-slate-300'
                      : 'border-transparent bg-slate-50/80 text-slate-400 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`grid h-6 w-6 place-items-center self-center rounded-full text-[13px] font-semibold tabular-nums sm:self-start ${
                    esHoy && !sel ? 'bg-teal-600 text-white' : ''
                  }`}
                >
                  {Number(iso.slice(8))}
                </span>
                {r && (
                  <span className="flex flex-col gap-0.5" aria-hidden>
                    {r.ingresos > 0 && (
                      <span
                        className={`h-1 rounded-full ${sel ? 'bg-teal-300' : 'bg-ingreso'}`}
                        style={{ width: `${Math.max(18, (r.ingresos / maxDia) * 100)}%` }}
                      />
                    )}
                    {r.egresos > 0 && (
                      <span
                        className={`h-1 rounded-full ${sel ? 'bg-orange-300' : 'bg-egreso'}`}
                        style={{ width: `${Math.max(18, (r.egresos / maxDia) * 100)}%` }}
                      />
                    )}
                    <span className={`hidden truncate text-[10px] font-medium tabular-nums sm:block ${sel ? 'text-slate-300' : r.neto < 0 ? 'text-rose-600' : 'text-slate-500'}`}>
                      {formatMonedaCompacta(r.neto)}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mx-1 mb-1 mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500 sm:mx-0 sm:mb-0">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-1 w-4 rounded-full bg-ingreso" aria-hidden /> Ingresos
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1 w-4 rounded-full bg-egreso" aria-hidden /> Egresos
            </span>
          </span>
          <span className="tabular-nums">
            Mes: <b className="text-teal-700">+{formatMonedaCompacta(totalMes.ingresos)}</b> ·{' '}
            <b className="text-orange-700">−{formatMonedaCompacta(totalMes.egresos)}</b> ·{' '}
            <b className={totalMes.neto < 0 ? 'text-rose-600' : 'text-slate-900'}>{formatMonedaCompacta(totalMes.neto)}</b>
          </span>
        </div>
      </Card>

      <Card className="lg:sticky lg:top-[5.5rem]">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="min-w-0 text-base font-semibold">{etiquetaDiaLarga(dia)}</h3>
            <Link href={`/carga?fecha=${dia}`} className="btn-secondary h-11 shrink-0 px-3 text-sm">
              <PlusCircle className="h-4 w-4" aria-hidden /> Cargar
            </Link>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[
              { label: 'Ingresos', valor: formatMoneda(rd.ingresos), color: 'text-teal-700' },
              { label: 'Egresos', valor: formatMoneda(rd.egresos), color: 'text-orange-700' },
              { label: 'Balance', valor: formatMoneda(rd.neto), color: rd.neto < 0 ? 'text-rose-600' : 'text-slate-900' },
            ].map((t) => (
              <div key={t.label} className="min-w-0 rounded-xl bg-slate-50 px-1.5 py-2">
                <dt className="text-[11px] font-medium text-slate-500">{t.label}</dt>
                <dd className={`truncate text-sm font-semibold tabular-nums ${t.color}`}>{t.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
        {delDia.length === 0 ? (
          <EmptyState titulo="Sin movimientos este día" texto="Con los filtros actuales no hay nada cargado en esta fecha." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {delDia.map((m) => (
              <MovimientoItem key={m.id} m={m} patente={m.vehiculo_id ? patentes.get(m.vehiculo_id) : null} onAbrir={onAbrir} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
