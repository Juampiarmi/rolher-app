'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatMoneda } from '@/lib/format';

/** Colores de GEA para los gráficos: grafito (efectivo / mejor día) y taupe cálido (digital / resto). */
const GRAFITO = 'bg-gea-grafito';
const TAUPE = 'bg-[#C8B6A0]';

const porcentaje = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

/** Barra segmentada fina: cuánto entró en efectivo y cuánto por canales digitales (MP, transferencia, tarjeta). */
export function MixCanales({ efectivo, digital }: { efectivo: number; digital: number }) {
  const total = efectivo + digital;
  if (total <= 0) return null;
  const pe = porcentaje(efectivo, total);
  const pd = 100 - pe;
  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${GRAFITO}`} aria-hidden />
          <b className="font-semibold text-slate-900">Efectivo {pe}%</b> · {formatMoneda(efectivo)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${TAUPE}`} aria-hidden />
          <b className="font-semibold text-slate-900">Digital / MP {pd}%</b> · {formatMoneda(digital)}
        </span>
      </figcaption>
      <div className="mt-2 flex h-2 gap-0.5" role="img" aria-label={`Ingresos del mes: efectivo ${pe}%, digital ${pd}%`}>
        {efectivo > 0 && <span className={`h-full rounded-full ${GRAFITO} transition-[width] duration-500`} style={{ width: `${pe}%` }} />}
        {digital > 0 && <span className={`h-full rounded-full ${TAUPE} transition-[width] duration-500`} style={{ width: `${pd}%` }} />}
      </div>
    </figure>
  );
}

const ddmm = (mes: string, dia: number) => `${String(dia).padStart(2, '0')}/${mes.slice(5, 7)}`;

/**
 * Mini gráfico de barras con los ingresos de cada día del mes. Destaca el mejor día; al pasar
 * el dedo o el mouse (o con las flechas del teclado) muestra el día y su monto.
 */
export function IngresosDiarios({ mes, diario }: { mes: string; diario: readonly number[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const max = Math.max(0, ...diario);
  if (max <= 0) return null;
  const mejor = diario.indexOf(max);
  const conIngresos = diario.filter((v) => v > 0).length;
  const n = diario.length;
  const foco = activo ?? mejor;

  const indiceDesde = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n)));
  };
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    setActivo((a) => {
      const base = a ?? mejor;
      if (e.key === 'Home') return 0;
      if (e.key === 'End') return n - 1;
      return Math.min(n - 1, Math.max(0, base + (e.key === 'ArrowRight' ? 1 : -1)));
    });
  };

  return (
    <figure className="min-w-0">
      <figcaption className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-semibold text-slate-700">Ingresos por día</span>
        <span className="tabular-nums text-slate-600" aria-live="polite">
          {activo === null ? 'Mejor día ' : ''}
          <b className="font-semibold text-slate-900">{ddmm(mes, foco + 1)}</b> · {formatMoneda(diario[foco] ?? 0)}
        </span>
      </figcaption>
      <div
        tabIndex={0}
        role="img"
        aria-label={`Ingresos diarios: ${conIngresos} días con ingresos; mejor día ${ddmm(mes, mejor + 1)} con ${formatMoneda(max)}. Usá las flechas para recorrer los días.`}
        onPointerMove={(e) => setActivo(indiceDesde(e))}
        onPointerDown={(e) => setActivo(indiceDesde(e))}
        onPointerLeave={() => setActivo(null)}
        onKeyDown={teclas}
        onBlur={() => setActivo(null)}
        className="mt-2 flex h-16 touch-pan-y items-end gap-[2px] rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gea-grafito/20"
      >
        {diario.map((v, i) => {
          const alto = v > 0 ? Math.max(6, (v / max) * 100) : 0;
          const resaltado = i === foco;
          return (
            <span key={i} className="flex h-full min-w-0 flex-1 items-end">
              <span
                className={`w-full rounded-t-[3px] transition-[height,background-color] duration-300 ${
                  v <= 0 ? 'h-[2px] rounded-[1px] bg-stone-200' : resaltado ? GRAFITO : i === mejor ? 'bg-gea-grafito/70' : TAUPE
                }`}
                style={v > 0 ? { height: `${alto}%` } : undefined}
              />
            </span>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400" aria-hidden>
        <span>1</span>
        <span>{Math.ceil(n / 2)}</span>
        <span>{n}</span>
      </div>
    </figure>
  );
}
