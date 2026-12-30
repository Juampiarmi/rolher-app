'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Clock,
  CreditCard,
  FileText,
  Landmark,
  PlusCircle,
  Printer,
  Scale,
  Wallet,
  X,
} from 'lucide-react';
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
import { TraspasoSheet } from '@/components/cajas/TraspasoSheet';
import { InformeSheet } from '@/components/informe/InformeSheet';
import { fetchCuotas, fetchMovimientos, fetchTraspasos, fetchVehiculos } from '@/lib/data';
import { patentePorId } from '@/lib/movimientos';
import { calcularKpis, flujoMensual } from '@/lib/finance';
import {
  diasPeriodo,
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
import { useAccesoHotel } from '@/lib/useAccesoHotel';
import { GeaAccesoRapido } from '@/components/hotel/GeaMarca';
import { esRetiro, type Cuota, type Movimiento, type Result, type Traspaso, type Vehiculo } from '@/lib/types';
import { enFiltroUnidad, etiquetaFiltroUnidad, partirFiltroUnidad, resultadoPorPlaza, UNIDAD_CON_SEDE } from '@/lib/sedes';
import { DesglosePlazas } from '@/components/DesglosePlazas';

interface DatosDashboard {
  movs: Movimiento[];
  cuotas: Cuota[];
  vehiculos: Vehiculo[];
  traspasos: Traspaso[];
  /** Aviso no bloqueante (ej. falta la migración de traspasos). */
  avisoTraspasos: string | null;
}

async function cargarDashboard(): Promise<Result<DatosDashboard>> {
  const [movs, cuotas, vehiculos, traspasos] = await Promise.all([fetchMovimientos(), fetchCuotas(), fetchVehiculos(), fetchTraspasos()]);
  if (movs.error !== null) return { data: null, error: movs.error };
  if (cuotas.error !== null) return { data: null, error: cuotas.error };
  // Flota y traspasos son complementarios: si fallan, el dashboard sigue.
  return {
    data: {
      movs: movs.data,
      cuotas: cuotas.data,
      vehiculos: vehiculos.error === null ? vehiculos.data : [],
      traspasos: traspasos.error === null ? traspasos.data : [],
      avisoTraspasos: traspasos.error,
    },
    error: null,
  };
}

const mesLargo = (iso: string) =>
  parseISODate(iso)?.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) ?? iso.slice(0, 7);

const pct1 = (n: number) => `${(n * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`;

export default function DashboardPage() {
  const accesoHotel = useAccesoHotel();
  const [unidad, setUnidad] = useState('');
  const [periodo, setPeriodo] = useState<PeriodoDash>('MES');
  const [seleccionado, setSeleccionado] = useState<Movimiento | null>(null);
  const [confirmacion, setConfirmacion] = useState<string | null>(null);
  const [cajas, setCajas] = useState(false);
  const [informe, setInforme] = useState(false);
  const { data, error, cargando, recargar } = useAsync(cargarDashboard);
  const { unidades } = useUnidades();
  const filtro = unidad || null;
  /** Unidad sin plaza ("UBER:SALTA" → "UBER") y texto para títulos ("UBER Salta"). */
  const unidadBase = partirFiltroUnidad(unidad).unidad;
  const etiquetaUnidad = filtro ? etiquetaFiltroUnidad(filtro) : null;
  const hoy = hoyISO();

  const rango = useMemo(() => rangoDashboard(periodo, hoy), [periodo, hoy]);
  const kpis = useMemo(() => (data ? calcularKpis(data.movs, data.cuotas, filtro, data.traspasos) : null), [data, filtro]);
  const dias = useMemo(
    () => diasPeriodo(rango.desde, rango.hasta, data ? data.movs.filter((m) => enFiltroUnidad(m, filtro)) : [], hoy),
    [rango, data, filtro, hoy],
  );
  const nTraspasos = useMemo(
    () => (data ? data.traspasos.filter((t) => enFiltroUnidad(t, filtro)).length : 0),
    [data, filtro],
  );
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
  /** UBER por plaza en el período: con UBER elegida, o en "Todas" si hubo actividad de UBER. */
  const plazas = useMemo(() => {
    if (!data || (unidadBase !== null && unidadBase !== UNIDAD_CON_SEDE)) return null;
    const filas = resultadoPorPlaza(data.movs, rango.desde, rango.hasta, esRetiro);
    return unidadBase === UNIDAD_CON_SEDE || filas.some((f) => f.cantidad > 0) ? filas : null;
  }, [data, unidadBase, rango]);
  const recientes = useMemo(
    () => (data ? data.movs.filter((m) => enFiltroUnidad(m, filtro)).slice(0, 8) : []),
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
      {/* Encabezado de la hoja impresa */}
      <div className="print-only mb-4 border-b border-slate-300 pb-3 text-sm text-slate-600">
        <p className="text-base font-semibold text-slate-900">RolHer · Reporte ejecutivo</p>
        <p>
          Período: {PERIODO_DASH_LABEL[periodo]}
          {rango.desde ? ` (${rango.desde} a ${rango.hasta ?? hoy})` : ''} · Unidad: {etiquetaUnidad ?? 'Todas'} · Emitido el {hoy}
        </p>
      </div>
      <div className="print:hidden">
      {/* Acceso rápido al módulo privado: solo para usuarios con rol hotel_admin (al resto no le cambia nada). */}
      {accesoHotel && <GeaAccesoRapido />}
      <PageHeader
        title="Dashboard"
        subtitle="Caja real, resultado del período y rentabilidad por unidad"
        action={
          <div className="no-print grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => setInforme(true)} className="btn-secondary px-3 text-sm sm:px-4 sm:text-base">
              <FileText className="h-5 w-5" aria-hidden /> Informes / Contador
            </button>
            <button type="button" onClick={() => window.print()} className="btn-secondary px-3 text-sm sm:px-4 sm:text-base">
              <Printer className="h-5 w-5" aria-hidden /> Imprimir
            </button>
            <Link href="/carga" className="btn-primary col-span-2 px-4">
              <PlusCircle className="h-5 w-5" aria-hidden /> Nueva carga
            </Link>
          </div>
        }
      />
      </div>
      <ConfigBanner />
      {confirmacion && (
        <p role="status" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {confirmacion}
          <button type="button" onClick={() => setConfirmacion(null)} className="shrink-0 text-emerald-700" aria-label="Cerrar aviso">
            <X className="h-4 w-4" />
          </button>
        </p>
      )}

      {/* Barra de filtros: en escritorio, una sola fila fija con efecto vidrio */}
      <div className="no-print mb-5 sm:sticky sm:top-[4.5rem] sm:z-20">
        <div className="space-y-2 sm:glass sm:flex sm:items-center sm:gap-2 sm:space-y-0 sm:overflow-x-auto sm:rounded-2xl sm:border sm:p-1.5">
          <UnidadFiltro value={unidad} onChange={setUnidad} className="sm:mx-0 sm:shrink-0 sm:overflow-visible sm:px-0 sm:pb-0" />
          <span className="hidden h-7 w-px shrink-0 bg-slate-200 sm:block" aria-hidden />
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:shrink-0 sm:overflow-visible sm:px-0 sm:pb-0" role="group" aria-label="Período">
            {PERIODOS_DASH.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriodo(p)}
                aria-pressed={periodo === p}
                className={`chip ${
                  periodo === p
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {PERIODO_DASH_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {cargando && !data ? (
        <LoadingState texto="Cargando indicadores…" forma="kpis" />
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
              acento
              negativo={kpis.cajaReal < 0}
            />
            <KpiCard
              label="Ingresos"
              valor={formatMoneda(actual.ingresos)}
              icon={ArrowUpRight}
              tono="ingreso"
              tendencia={tendencia(actual.ingresos, previo?.ingresos, true)}
              promedioDiario={actual.ingresos / dias}
            />
            <KpiCard
              label="Egresos operativos"
              valor={formatMoneda(actual.egresos)}
              icon={ArrowDownRight}
              tono="egreso"
              tendencia={tendencia(actual.egresos, previo?.egresos, false)}
              promedioDiario={actual.egresos / dias}
            />
            <KpiCard
              label="Resultado neto"
              valor={formatMoneda(actual.resultado)}
              detalle={
                (actual.margen === null ? 'Sin ingresos en el período' : `Margen ${pct1(actual.margen)}`) +
                (actual.retiros > 0 ? ` · Retiros de socios ${formatMoneda(actual.retiros)} aparte` : '')
              }
              icon={Scale}
              destacado
              negativo={actual.resultado < 0}
              tendencia={tendencia(actual.resultado, previo?.resultado, true)}
              promedioDiario={actual.resultado / dias}
            />
          </div>

          {plazas && (
            <Card className="p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">UBER por plaza</h2>
                <p className="text-xs text-slate-500">
                  {PERIODO_DASH_LABEL[periodo]} · retiros de socios aparte
                </p>
              </div>
              <DesglosePlazas filas={plazas} etiquetaEgresos="Egresos op." etiquetaNeto="Resultado" />
            </Card>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">Participación por unidad</h2>
                <p className="text-xs text-slate-500">{PERIODO_DASH_LABEL[periodo]} · todas las unidades</p>
              </div>
              <ParticipacionUnidades datos={participacion} resaltar={unidadBase} />
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">Top 5 categorías de egresos</h2>
                <p className="text-xs text-slate-500">
                  {PERIODO_DASH_LABEL[periodo]}
                  {etiquetaUnidad ? ` · ${etiquetaUnidad}` : ''}
                </p>
              </div>
              <TopEgresos {...top} />
            </Card>
          </div>

          <ProyeccionReservas
            resultadoMes={mes}
            etiquetaMes={`${mesLargo(hoy)}${etiquetaUnidad ? ` · ${etiquetaUnidad}` : ''}`}
          />

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Disponible por medio de pago</h2>
                <p className="text-xs text-slate-500">
                  Suma = caja real{nTraspasos > 0 ? ` · incluye ${nTraspasos} movimiento${nTraspasos === 1 ? '' : 's'} entre cajas` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setCajas(true)} className="no-print btn-secondary h-11 w-full px-3 text-sm sm:w-auto">
                <ArrowLeftRight className="h-4 w-4" aria-hidden /> Movimiento entre cajas
              </button>
            </div>
            {data?.avisoTraspasos && (
              <p className="no-print mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Traspasos no disponibles: {data.avisoTraspasos}
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                { label: 'Efectivo', detalle: 'Caja física, plata en mano', valor: kpis.saldos.efectivo, icon: Banknote },
                { label: 'Digital', detalle: 'Transferencia + Mercado Pago', valor: kpis.saldos.digital, icon: Landmark },
                { label: 'Tarjeta', detalle: 'Liquidaciones y cuotas cobradas', valor: kpis.saldos.tarjeta, icon: CreditCard },
              ].map(({ label, detalle, valor, icon: Icon }) => (
                <div key={label} className="flex items-start gap-3 rounded-xl border border-slate-200/80 p-3">
                  <span className="icono-caja h-9 w-9">
                    <Icon className="h-4 w-4" aria-hidden />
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
            <h2 className="mb-3 text-base font-semibold">Ingresos vs. egresos operativos · últimos 6 meses</h2>
            <FlujoChart data={flujo} />
          </Card>

          <Card className="no-print">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-base font-semibold">Últimos movimientos</h2>
              <Link href="/movimientos" className="inline-flex h-11 items-center px-1 text-sm font-medium text-slate-600 hover:text-slate-900">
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

      <InformeSheet abierto={informe} onClose={() => setInforme(false)} unidadInicial={unidad} />
      <TraspasoSheet abierto={cajas} onClose={() => setCajas(false)} unidadInicial={unidadBase ?? ''} onCambio={() => void recargar()} />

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
