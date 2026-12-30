'use client';

import { useEffect, useId, useState } from 'react';
import { PiggyBank, RotateCcw } from 'lucide-react';
import { distribuir, normalizarRegla, REGLA_POR_DEFECTO, type ReglaReservas } from '@/lib/analitica';
import { formatMoneda } from '@/lib/format';

const CLAVE = 'rolher:regla-reservas';

function leerRegla(): ReglaReservas {
  try {
    const crudo = window.localStorage.getItem(CLAVE);
    return crudo ? normalizarRegla(JSON.parse(crudo) as Partial<ReglaReservas>) : REGLA_POR_DEFECTO;
  } catch {
    return REGLA_POR_DEFECTO;
  }
}

// Variables de tema: el fondo de reserva se ve en claro y en oscuro.
const COLORES = { fondo: 'rgb(var(--slate-900))', impuestos: 'rgb(var(--slate-500))', utilidad: 'rgb(var(--teal-600))' } as const;

interface ControlProps {
  label: string;
  detalle: string;
  valor: number;
  max: number;
  monto: number;
  color: string;
  onChange: (v: number) => void;
}

function Control({ label, detalle, valor, max, monto, color, onChange }: ControlProps) {
  const id = useId();
  return (
    <div className="rounded-xl border border-slate-200/80 p-3">
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={`${id}-n`} className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-medium text-slate-900">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} aria-hidden />
            {label}
          </span>
          <span className="block pl-[18px] text-xs text-slate-500">{detalle}</span>
        </label>
        <span className="shrink-0 text-right text-base font-semibold tabular-nums text-slate-900">{formatMoneda(monto)}</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={valor}
          onChange={(e) => onChange(Math.min(Number(e.target.value), max))}
          aria-label={`${label} (porcentaje)`}
          className="h-11 min-w-0 flex-1 cursor-pointer accent-slate-900"
        />
        <div className="relative w-20 shrink-0">
          <input
            id={`${id}-n`}
            type="number"
            inputMode="numeric"
            min={0}
            max={max}
            step={1}
            value={valor}
            onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
            className="input h-12 pr-7 text-right tabular-nums"
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">%</span>
        </div>
      </div>
    </div>
  );
}

/** Reparte el resultado neto positivo del mes en reservas y utilidad distribuible. Regla guardada por dispositivo. */
export function ProyeccionReservas({ resultadoMes, etiquetaMes }: { resultadoMes: number; etiquetaMes: string }) {
  const [regla, setRegla] = useState<ReglaReservas>(REGLA_POR_DEFECTO);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    setRegla(leerRegla());
    setListo(true);
  }, []);

  useEffect(() => {
    if (!listo) return;
    try {
      window.localStorage.setItem(CLAVE, JSON.stringify(regla));
    } catch {
      /* almacenamiento no disponible: la regla vale solo para esta sesión */
    }
  }, [regla, listo]);

  const d = distribuir(resultadoMes, regla);
  const esDefecto = regla.fondo === REGLA_POR_DEFECTO.fondo && regla.impuestos === REGLA_POR_DEFECTO.impuestos;
  const actualizar = (parcial: Partial<ReglaReservas>) => setRegla((r) => normalizarRegla({ ...r, ...parcial }));

  const tramos = [
    { k: 'fondo', pct: regla.fondo, color: COLORES.fondo },
    { k: 'impuestos', pct: regla.impuestos, color: COLORES.impuestos },
    { k: 'utilidad', pct: d.pctUtilidad, color: COLORES.utilidad },
  ].filter((t) => t.pct > 0);

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="reservas-titulo">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100">
            <PiggyBank className="h-4 w-4 text-slate-600" aria-hidden />
          </span>
          <div>
            <h2 id="reservas-titulo" className="text-base font-semibold">
              Proyección de Reservas y Utilidad Neta
            </h2>
            <p className="text-xs text-slate-500">Sobre el resultado neto de {etiquetaMes}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Resultado del mes</p>
          <p className={`text-lg font-semibold tabular-nums ${resultadoMes < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {formatMoneda(resultadoMes)}
          </p>
        </div>
      </div>

      {d.base <= 0 && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          {resultadoMes < 0
            ? 'El mes viene con resultado negativo: no hay utilidad para reservar ni distribuir.'
            : 'Todavía no hay resultado positivo este mes. Podés dejar configurada la regla igual.'}
        </p>
      )}

      <div className="mb-4 flex h-3 gap-0.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        {tramos.map((t) => (
          <div key={t.k} className="h-full transition-[width] duration-300 ease-out" style={{ width: `${t.pct}%`, background: t.color }} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Control
          label="Fondo Mantenimiento / Flota"
          detalle="Services, cubiertas, reparaciones"
          valor={regla.fondo}
          max={100}
          monto={d.fondo}
          color={COLORES.fondo}
          onChange={(v) => actualizar({ fondo: v })}
        />
        <Control
          label="Reserva Impuestos / Estructura"
          detalle="IIBB, ganancias, contador, fijos"
          valor={regla.impuestos}
          max={100 - regla.fondo}
          monto={d.impuestos}
          color={COLORES.impuestos}
          onChange={(v) => actualizar({ impuestos: v })}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COLORES.utilidad }} aria-hidden />
            Utilidad Distribuible
          </p>
          <p className="pl-[18px] text-xs tabular-nums text-slate-600">{d.pctUtilidad}% · el resto después de reservas</p>
        </div>
        <p className="shrink-0 text-xl font-semibold tabular-nums text-teal-800" aria-live="polite">
          {formatMoneda(d.utilidad)}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>La regla se guarda en este dispositivo.</span>
        <button
          type="button"
          onClick={() => setRegla(REGLA_POR_DEFECTO)}
          disabled={esDefecto}
          className="no-print inline-flex h-11 items-center gap-1.5 rounded-lg px-2.5 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restablecer 20 / 10 / 70
        </button>
      </div>
    </section>
  );
}
