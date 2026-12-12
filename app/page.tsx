'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { X, ArrowDownRight, ArrowUpRight, Banknote, Clock, CreditCard, Landmark, PlusCircle, Scale, Wallet } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { UnidadFiltro } from '@/components/UnidadFiltro';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { FlujoChart } from '@/components/dashboard/FlujoChart';
import { ParticipacionUnidades } from '@/components/dashboard/ParticipacionUnidades';
import { TopEgresos } from '@/components/dashboard/TopEgresos';
import { ProyeccionReservas } from '@/components/dashboard/ProyeccionReservas';
import { MovimientoItem } from '@/components/movimientos/MovimientoItem';
import { MovimientoDetalle } from '@/components/movimientos/MovimientoDetalle';
import { fetchCuotas, fetchMovimientos, fetchVehiculos } from '@/lib/data';
import { patentePorId } from '@/lib/movimientos';
import { calcularKpis, flujoMensual } from '@/lib/finance';
import {
  participacionPorUnidad,
  PERIODO_DASH_LABEL,
  PERIODOS_DASH,
  rangoDashboard,
  resumen,
  topCategoriasEgresos,
  variacion,
  type PeriodoDash,
} from '@/lib/analitica';
import { formatMoneda, hoyISO, parseISODate } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { useUnidades } from '@/lib/useUnidades';
import type { Cuota, Movimiento, Result, Vehiculo } from '@/lib/types';

async function cargarDashboard(): Promise<Result<{ movs: Movimiento[]; cuotas: Cuota[]; vehiculos: Vehiculo[] }>> {
  const [movs, cuotas, vehiculos] = await Promise.all([fetchMovimientos(), fetchCuotas(), fetchVehiculos()]);
  if (movs.error !== null) return { data: null, error: movs.error };
  if (cuotas.error !== null) return { data: null, error: cuotas.error };
  // La flota solo aporta las patentes del listado: si falla, el dashboard sigue.
  return { data: { movs: movs.data, cuotas: cuotas.data, vehiculos: vehiculos.error === null ? vehiculos.data : [] }, error: null };
}

const mesLargo = (iso: string) =>
  parseISODate(iso)?.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) ?? iso.slice(0, 7);

const pct1 = (n: number) => `${(n * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`;

export default function DashboardPage() {
  const [unidad, setUnidad] = useState('');
  const [periodo, setPeriodo] = useState<PeriodoDash>('MES');
  const [seleccionado, setSeleccionado] = useState<Movimiento | null>(null);
  const [confirmacion, setConfirmacion] = useState<string | null>(null);
  const { data, error, cargando, recargar } = useAsync(cargarDashboard);
  const { unidades } = useUnidades();
  const filtro = unidad || null;
  const hoy = hoyISO();

  const rango = useMemo(() => rangoDashboard(periodo, hoy), [periodo, hoy]);
  const kpis = useMemo(() => (data ? calcularKpis(data.movs, data.cuotas, filtro) : null), [data, filtro]);
  const actual = useMemo(() => (data ? resumen(data.movs, filtro, rango.desde, rango.hasta) : null), [data, filtro, rango]);
  const previo = useMemo(
    () => (data && rango.comparacion ? resumen(data.movs, filtro, rango.prevDesde, rango.prevHasta) : null),
    [data, filtro, rango],
  );
  const participacion = useMemo(
    () => (data ? participacionPorUnidad(data.movs, rango.desde, rango.hasta, unidades) : []),
    [data, rango, unidades],
  );
  const top = useMemo(
    () => (data ? topCategoriasEgresos(data.movs, filtro, rango.desde, rango.hasta) : { top: [], total: 0, resto: 0 }),
    [data, filtro, rango],
  );
  const mes = useMemo(() => {
    const r = rangoDashboard('MES', hoy);
    return data ? resumen(data.movs, filtro, r.desde, r.hasta).resultado : 0;
  }, [data, filtro, hoy]);
  const flujo = useMemo(() => (data ? flujoMensual(data.movs, filtro) : []), [data, filtro]);
  const patentes = useMemo(() => patentePorId(data?.vehiculos ?? []), [data]);
  const recientes = useMemo(
    () => (data ? data.movs.filter((m) => !filtro || m.unidad === filtro).slice(0, 8) : []),
    [data, filtro],
  );
  const cuotasSeleccionado = useMemo(
    () => (seleccionado && data ? data.cuotas.filter((c) => c.movimiento_id === seleccionado.id) : []),
    [seleccionado, data],
  );

  const tendencia = (a: number, b: number | undefined, subirEsBueno: boolean) =>
    previo && rango.comparacion && b !== undefined
      ? { valor: variacion(a, b), subirEsBueno, texto: rango.comparacion }
      : undefined;

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Caja real, resultado del período y rentabilidad por unidad"
        action={
          <Link href="/carga" className="btn-primary w-full sm:w-auto">
            <PlusCircle className="h-5 w-5" aria-hidden /> Nueva carga
          </Link>
        }
      />
      <ConfigBanner />
      {confirmacion && (
        <p role="status" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {confirmacion}
          <button type="button" onClick={() => setConfirmacion(null)} className="shrink-0 text-emerald-700" aria-label="Cerrar aviso">
            <X className="h-4 w-4" />
          </button>
        </p>
      )}

      <div className="mb-5 space-y-3">
        <UnidadFiltro value={unidad} onChange={setUnidad} />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Período">
          {PERIODOS_DASH.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriodo(p)}
              aria-pressed={periodo === p}
              className={`h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition ${
                periodo === p
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {PERIODO_DASH_LABEL[p]}
            </button>
          ))}
        </div>
      </div>

      {cargando && !data ? (
        <LoadingState texto="Cargando indicadores…" />
      ) : error ? (
        <ErrorState mensaje={error} onRetry={() => void recargar()} />
      ) : kpis && actual ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Caja real disponible"
              valor={formatMoneda(kpis.cajaReal)}
              detalle="Acumulado · contado + cuotas cobradas − egresos"
              icon={Wallet}
              destacado
              negativo={kpis.cajaReal < 0}
            />
            <KpiCard
              label="Ingresos"
              valor={formatMoneda(actual.ingresos)}
              icon={ArrowUpRight}
              tendencia={tendencia(actual.ingresos, previo?.ingresos, true)}
            />
            <KpiCard
              label="Egresos"
              valor={formatMoneda(actual.egresos)}
              icon={ArrowDownRight}
              tendencia={tendencia(actual.egresos, previo?.egresos, false)}
            />
            <KpiCard
              label="Resultado neto"
              valor={formatMoneda(actual.resultado)}
              detalle={actual.margen === null ? 'Sin ingresos en el período' : `Margen ${pct1(actual.margen)}`}
              icon={Scale}
              negativo={actual.resultado < 0}
              tendencia={tendencia(actual.resultado, previo?.resultado, true)}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">Participación por unidad</h2>
                <p className="text-xs text-slate-500">{PERIODO_DASH_LABEL[periodo]} · todas las unidades</p>
              </div>
              <ParticipacionUnidades datos={participacion} resaltar={filtro} />
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">Top 5 categorías de egresos</h2>
                <p className="text-xs text-slate-500">
                  {PERIODO_DASH_LABEL[periodo]}
                  {filtro ? ` · ${filtro}` : ''}
                </p>
              </div>
              <TopEgresos {...top} />
            </Card>
          </div>

          <ProyeccionReservas
            resultadoMes={mes}
            etiquetaMes={`${mesLargo(hoy)}${filtro ? ` · ${filtro}` : ''}`}
          />

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">Disponible por medio de pago</h2>
              <p className="text-xs text-slate-500">Suma = caja real</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                { label: 'Efectivo', detalle: 'Caja física, plata en mano', valor: kpis.saldos.efectivo, icon: Banknote },
                { label: 'Digital', detalle: 'Transferencia + Mercado Pago', valor: kpis.saldos.digital, icon: Landmark },
                { label: 'Tarjeta', detalle: 'Liquidaciones y cuotas cobradas', valor: kpis.saldos.tarjeta, icon: CreditCard },
              ].map(({ label, detalle, valor, icon: Icon }) => (
                <div key={label} className="flex items-start gap-3 rounded-xl border border-slate-200/80 p-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100">
                    <Icon className="h-4 w-4 text-slate-600" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{label}</p>
                    <p className={`truncate text-lg font-semibold tabular-nums ${valor < 0 ? 'text-rose-600' : ''}`}>
                      {formatMoneda(valor)}
                    </p>
                    <p className="text-xs text-slate-500">{detalle}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {kpis.porCobrar > 0 && (
            <Link href="/cuotas" className="card-interactiva flex items-center justify-between gap-3 p-4">
              <span className="flex items-center gap-3 text-sm text-slate-600">
                <Clock className="h-5 w-5 text-slate-400" aria-hidden />
                Cuotas pendientes de cobro
              </span>
              <span className="font-semibold tabular-nums">{formatMoneda(kpis.porCobrar)}</span>
            </Link>
          )}

          <Card className="p-4 sm:p-5">
            <h2 className="mb-3 text-base font-semibold">Ingresos vs. egresos · últimos 6 meses</h2>
            <FlujoChart data={flujo} />
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-base font-semibold">Últimos movimientos</h2>
              <Link href="/movimientos" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Ver todos →
              </Link>
            </div>
            {recientes.length === 0 ? (
              <EmptyState titulo="Todavía no hay movimientos" texto="Registrá el primer ingreso o egreso desde Carga Rápida." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {recientes.map((m) => (
                  <MovimientoItem
                    key={m.id}
                    m={m}
                    patente={m.vehiculo_id ? patentes.get(m.vehiculo_id) : null}
                    onAbrir={setSeleccionado}
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}

      <MovimientoDetalle
        movimiento={seleccionado}
        cuotas={cuotasSeleccionado}
        vehiculos={data?.vehiculos ?? []}
        onClose={() => setSeleccionado(null)}
        onCambio={(msg) => {
          setSeleccionado(null);
          setConfirmacion(msg);
          void recargar();
        }}
      />
    </>
  );
}
