'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, PlusCircle, Scale } from 'lucide-react';
import { arqueoCaja, BILLETES_ARS, type SaldoCanal } from '@/lib/hotel';
import { formatMoneda } from '@/lib/format';
import { etiquetaMesLarga } from '@/lib/almanaque';
import { parseMonto } from '@/lib/validation';
import { GEA_VIDRIO } from '@/components/hotel/GeaMarca';
import { Desplegable } from '@/components/hotel/GeaUi';

const claveFondo = (mes: string) => `gea-arqueo-fondo-${mes}`;
const leer = (k: string) => {
  try {
    return window.localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
const guardar = (k: string, v: string) => {
  try {
    if (v) window.localStorage.setItem(k, v);
    else window.localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento (modo privado): el fondo se usa solo en esta pantalla */
  }
};

/**
 * Arqueo rápido: el efectivo contado en mano contra el efectivo registrado en el mes
 * (+ el fondo con el que arrancó el cajón, que se recuerda en este dispositivo).
 * No guarda nada en la base.
 */
export function ArqueoCaja({ efectivo, mes }: { efectivo: SaldoCanal; mes: string }) {
  const uid = useId();
  const [abierto, setAbierto] = useState(false);
  const [fondo, setFondo] = useState('');
  const [contado, setContado] = useState('');
  const [billetes, setBilletes] = useState<Record<number, string>>({});
  const [porBillete, setPorBillete] = useState(false);

  useEffect(() => {
    setFondo(leer(claveFondo(mes)));
    setContado('');
    setBilletes({});
  }, [mes]);

  const fondoNum = parseMonto(fondo) ?? 0;
  const registrado = fondoNum + efectivo.saldo;
  const totalBilletes = useMemo(
    () => BILLETES_ARS.reduce((a, b) => a + b * (Number.parseInt(billetes[b] ?? '', 10) || 0), 0),
    [billetes],
  );
  const contadoNum = porBillete ? (totalBilletes > 0 ? totalBilletes : null) : parseMonto(contado);
  const res = contadoNum === null ? null : arqueoCaja(contadoNum, registrado);

  const tono =
    res?.estado === 'CUADRA'
      ? { caja: 'border-emerald-200 bg-emerald-50 text-emerald-900', Icono: CheckCircle2, titulo: 'La caja cuadra' }
      : res?.estado === 'SOBRA'
        ? { caja: 'border-sky-200 bg-sky-50 text-sky-900', Icono: PlusCircle, titulo: `Sobran ${formatMoneda(res.diferencia)}` }
        : res
          ? { caja: 'border-rose-200 bg-rose-50 text-rose-900', Icono: AlertTriangle, titulo: `Faltan ${formatMoneda(-res.diferencia)}` }
          : null;

  return (
    <section className={`${GEA_VIDRIO} overflow-hidden`}>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls={`${uid}-arqueo`}
        className="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-gea-lino/60"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gea-lino text-gea-grafito ring-1 ring-inset ring-gea-borde">
          <Scale className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">Arqueo de caja</span>
          <span className="block truncate text-sm tabular-nums text-slate-500">
            {res && tono ? tono.titulo : `Efectivo registrado ${formatMoneda(registrado)} · contá y compará`}
          </span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition ${abierto ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      <Desplegable abierto={abierto} id={`${uid}-arqueo`}>
        <div className="space-y-4 border-t border-slate-100 px-4 pb-4 pt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-fondo`} className="label">
                Fondo inicial del cajón <span className="font-normal text-slate-500">(opcional)</span>
              </label>
              <input
                id={`${uid}-fondo`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="$ 0"
                value={fondo}
                onChange={(e) => {
                  setFondo(e.target.value);
                  guardar(claveFondo(mes), e.target.value.trim());
                }}
                className="input tabular-nums"
              />
              <p className="mt-1 text-xs text-slate-500">
                Con lo que arrancó <span className="first-letter:uppercase">{etiquetaMesLarga(mes)}</span>. Se recuerda en este dispositivo.
              </p>
            </div>
            <div>
              <label htmlFor={`${uid}-contado`} className="label">
                Efectivo contado en mano
              </label>
              <input
                id={`${uid}-contado`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="$ 0"
                value={porBillete ? (totalBilletes ? String(totalBilletes) : '') : contado}
                readOnly={porBillete}
                onChange={(e) => setContado(e.target.value)}
                className={`input tabular-nums ${porBillete ? 'bg-slate-50 text-slate-700' : ''}`}
              />
              <button
                type="button"
                onClick={() => setPorBillete((p) => !p)}
                aria-expanded={porBillete}
                className="mt-1 inline-flex h-11 items-center text-sm font-medium text-teal-700 hover:underline"
              >
                {porBillete ? 'Escribir el total' : 'Contar por billete'}
              </button>
            </div>
          </div>

          {porBillete && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Cantidad por billete">
              {BILLETES_ARS.map((b) => (
                <label key={b} className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5">
                  <span className="w-16 shrink-0 text-sm font-medium tabular-nums text-slate-600">{formatMoneda(b)}</span>
                  <span className="text-slate-400" aria-hidden>
                    ×
                  </span>
                  <input
                    inputMode="numeric"
                    pattern="[0-9]*"
                    aria-label={`Billetes de ${formatMoneda(b)}`}
                    placeholder="0"
                    value={billetes[b] ?? ''}
                    onChange={(e) => setBilletes((x) => ({ ...x, [b]: e.target.value.replace(/\D/g, '').slice(0, 5) }))}
                    className="h-10 w-full min-w-0 rounded-lg border-0 bg-transparent text-right text-base tabular-nums focus:ring-2 focus:ring-teal-600/30"
                  />
                </label>
              ))}
            </div>
          )}

          <dl className="grid grid-cols-3 gap-2 rounded-xl bg-gea-lino p-3 text-sm ring-1 ring-inset ring-gea-borde">
            <div className="min-w-0">
              <dt className="text-xs text-stone-500">Registrado</dt>
              <dd className="truncate font-semibold tabular-nums text-gea-grafito">{formatMoneda(registrado)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-stone-500">Contado</dt>
              <dd className="truncate font-semibold tabular-nums text-gea-grafito">{contadoNum === null ? '—' : formatMoneda(contadoNum)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-stone-500">Diferencia</dt>
              <dd className="truncate font-semibold tabular-nums text-gea-grafito">
                {res ? `${res.diferencia > 0 ? '+' : res.diferencia < 0 ? '−' : ''}${formatMoneda(Math.abs(res.diferencia))}` : '—'}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-slate-500">
            Registrado = fondo inicial + ingresos en efectivo ({formatMoneda(efectivo.ingresos)}) − egresos en efectivo ({formatMoneda(efectivo.egresos)}) del mes.
          </p>

          <div aria-live="polite">
            {res && tono && (
              <p className={`flex items-center gap-2 rounded-xl border px-3.5 py-3 font-semibold ${tono.caja}`}>
                <tono.Icono className="h-5 w-5 shrink-0" aria-hidden />
                {tono.titulo}
              </p>
            )}
          </div>
        </div>
      </Desplegable>
    </section>
  );
}
