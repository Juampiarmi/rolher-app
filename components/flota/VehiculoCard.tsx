import Link from 'next/link';
import { CalendarCheck, ShieldCheck, TrendingDown, TrendingUp, Wrench, type LucideIcon } from 'lucide-react';
import { Badge, type Tono } from '@/components/ui';
import { nivelService, nivelVencimiento, type NivelAlerta, type ResultadoVehiculo } from '@/lib/finance';
import { formatFecha, formatMoneda } from '@/lib/format';
import { formatoPatente, mostrarPatente } from '@/lib/validation';
import { PatenteMercosur } from '@/components/PatenteMercosur';
import type { Vehiculo } from '@/lib/types';

const TONO: Record<NivelAlerta, Tono> = { ok: 'emerald', proxima: 'amber', vencida: 'rose', sin_dato: 'slate' };

function textoVenc(nivel: NivelAlerta, dias: number | null, fecha: string | null): string {
  if (nivel === 'sin_dato') return 'Sin dato';
  if (nivel === 'vencida') return `Vencida (${formatFecha(fecha)})`;
  if (dias === 0) return 'Vence hoy';
  return nivel === 'proxima' ? `Vence en ${dias} días` : `Al día · ${formatFecha(fecha)}`;
}

function Alerta({ icon: Icon, label, nivel, texto }: { icon: LucideIcon; label: string; nivel: NivelAlerta; texto: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="flex items-center gap-2 text-sm text-slate-600">
        <span className="icono-caja h-7 w-7 rounded-lg">
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        {label}
      </span>
      <Badge tono={TONO[nivel]}>{texto}</Badge>
    </div>
  );
}

export function VehiculoCard({ v, resultado }: { v: Vehiculo; resultado: ResultadoVehiculo }) {
  const vtv = nivelVencimiento(v.vtv_vencimiento);
  const seguro = nivelVencimiento(v.seguro_vencimiento);
  const service = nivelService(v);
  const formato = formatoPatente(v.patente);

  return (
    <article className="card flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* Chapa argentina dibujada (Mercosur o formato viejo) */}
          <PatenteMercosur patente={v.patente} />
          <p className="mt-2 truncate text-sm font-medium text-slate-900">
            {v.marca} {v.modelo}
            {v.anio ? <span className="font-normal text-slate-500"> · {v.anio}</span> : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge>{v.unidad}</Badge>
          {formato && <span className="text-[11px] uppercase tracking-wider text-slate-400">{formato === 'MERCOSUR' ? 'Mercosur' : 'Formato viejo'}</span>}
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 p-3">
        <dl className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-500">Ingresos generados</dt>
            <dd className="truncate text-base font-semibold tabular-nums">{formatMoneda(resultado.ingresos)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-500">Gastos acumulados</dt>
            <dd className="truncate text-base font-semibold tabular-nums">{formatMoneda(resultado.gastos)}</dd>
          </div>
        </dl>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-200/80 pt-3">
          <span className="text-sm font-medium text-slate-600">Resultado neto</span>
          <span
            className={`flex items-center gap-1.5 text-lg font-semibold tabular-nums ${
              resultado.neto > 0 ? 'text-emerald-700' : resultado.neto < 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {resultado.neto > 0 ? (
              <TrendingUp className="h-4 w-4" aria-hidden />
            ) : resultado.neto < 0 ? (
              <TrendingDown className="h-4 w-4" aria-hidden />
            ) : null}
            {formatMoneda(resultado.neto)}
            <span className="sr-only">{resultado.neto >= 0 ? '(ganancia)' : '(pérdida)'}</span>
          </span>
        </div>
      </div>

      <div className="mt-3 divide-y divide-slate-100">
        <Alerta icon={CalendarCheck} label="VTV" nivel={vtv.nivel} texto={textoVenc(vtv.nivel, vtv.dias, v.vtv_vencimiento)} />
        <Alerta icon={ShieldCheck} label="Seguro" nivel={seguro.nivel} texto={textoVenc(seguro.nivel, seguro.dias, v.seguro_vencimiento)} />
        <Alerta
          icon={Wrench}
          label="Service"
          nivel={service.nivel}
          texto={
            service.kmRestantes === null
              ? 'Sin dato'
              : service.kmRestantes <= 0
                ? `Vencido (${Math.abs(service.kmRestantes).toLocaleString('es-AR')} km)`
                : `Faltan ${service.kmRestantes.toLocaleString('es-AR')} km`
          }
        />
      </div>

      <Link
        href={`/movimientos?vehiculo=${encodeURIComponent(v.id)}&periodo=TODO`}
        className="mt-3 inline-flex h-11 items-center justify-center rounded-lg border border-slate-200/80 text-sm font-medium text-slate-700 transition duration-150 hover:bg-slate-50 active:scale-[0.97]"
      >
        Ver movimientos de {mostrarPatente(v.patente)}
      </Link>
    </article>
  );
}
