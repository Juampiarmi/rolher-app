'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Radio, Search, X } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { UnidadFiltro } from '@/components/UnidadFiltro';
import { VehiculoCard } from '@/components/flota/VehiculoCard';
import { VehiculoModal } from '@/components/flota/VehiculoModal';
import { fetchMovimientos, fetchVehiculos, mapVehiculo } from '@/lib/data';
import { nivelService, nivelVencimiento, resultadoPorVehiculo, RESULTADO_VACIO } from '@/lib/finance';
import { getSupabase } from '@/lib/supabase';
import { useAsync } from '@/lib/useAsync';
import { useUnidades } from '@/lib/useUnidades';
import { buscarVehiculos, textoConteo } from '@/lib/vehiculos';
import { UNIDAD_ESTRUCTURA, type Movimiento, type Result, type Vehiculo } from '@/lib/types';
import { formatMoneda } from '@/lib/format';

async function cargarFlota(): Promise<Result<{ vehiculos: Vehiculo[]; movs: Movimiento[]; errorMovs: string | null }>> {
  const [v, m] = await Promise.all([fetchVehiculos(), fetchMovimientos()]);
  if (v.error !== null) return { data: null, error: v.error };
  // Si fallan los movimientos la flota sigue visible, solo sin resultados económicos.
  return {
    data: { vehiculos: v.data, movs: m.error === null ? m.data : [], errorMovs: m.error },
    error: null,
  };
}

const ordenar = (lista: Vehiculo[]) => [...lista].sort((a, b) => a.patente.localeCompare(b.patente));

export default function FlotaPage() {
  const [unidad, setUnidad] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const { unidades } = useUnidades();
  const [modal, setModal] = useState(false);
  const [enVivo, setEnVivo] = useState(false);
  const { data, setData, error, cargando, recargar } = useAsync(cargarFlota);

  const upsert = useCallback(
    (v: Vehiculo) =>
      setData((prev) => {
        if (!prev) return prev;
        const resto = prev.vehiculos.filter((x) => x.id !== v.id);
        return { ...prev, vehiculos: v.activo ? ordenar([...resto, v]) : resto };
      }),
    [setData],
  );

  // Realtime: altas/ediciones hechas desde otro dispositivo aparecen sin recargar.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    const canal = sb
      .channel('flota-vehiculos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vehiculos' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = (payload.old as { id?: string }).id;
          if (id) setData((prev) => (prev ? { ...prev, vehiculos: prev.vehiculos.filter((x) => x.id !== id) } : prev));
        } else {
          upsert(mapVehiculo(payload.new as Record<string, unknown>));
        }
      })
      .subscribe((status) => setEnVivo(status === 'SUBSCRIBED'));
    return () => {
      void sb.removeChannel(canal);
    };
  }, [setData, upsert]);

  const resultados = useMemo(() => resultadoPorVehiculo(data?.movs ?? []), [data]);
  const patentes = useMemo(() => new Set((data?.vehiculos ?? []).map((v) => v.patente)), [data]);
  const todos = useMemo(() => data?.vehiculos ?? [], [data]);
  const visibles = useMemo(
    () => buscarVehiculos(unidad ? todos.filter((v) => v.unidad === unidad) : todos, busqueda),
    [todos, unidad, busqueda],
  );
  const filtrando = Boolean(unidad || busqueda.trim());
  // Chips solo de unidades que tienen vehículos (ESTRUCTURA nunca); la elegida siempre se ve.
  const sinVehiculos = useMemo(() => {
    if (!data) return [UNIDAD_ESTRUCTURA];
    const conVehiculos = new Set(todos.map((v) => v.unidad));
    return [UNIDAD_ESTRUCTURA, ...unidades.filter((u) => !conVehiculos.has(u) && u !== unidad)];
  }, [data, todos, unidades, unidad]);
  const limpiarFiltros = () => {
    setBusqueda('');
    setUnidad('');
  };
  const alertas = useMemo(
    () =>
      visibles.filter((v) =>
        [nivelVencimiento(v.vtv_vencimiento).nivel, nivelVencimiento(v.seguro_vencimiento).nivel, nivelService(v).nivel].some(
          (n) => n === 'vencida' || n === 'proxima',
        ),
      ).length,
    [visibles],
  );
  const totalFlota = useMemo(
    () =>
      visibles.reduce(
        (acc, v) => {
          const r = resultados.get(v.id) ?? RESULTADO_VACIO;
          return { ingresos: acc.ingresos + r.ingresos, gastos: acc.gastos + r.gastos, neto: acc.neto + r.neto };
        },
        { ...RESULTADO_VACIO },
      ),
    [visibles, resultados],
  );
  const cerrarModal = useCallback(() => setModal(false), []);

  return (
    <>
      <PageHeader
        title="Flota"
        subtitle={
          data
            ? `${todos.length} ${todos.length === 1 ? 'vehículo' : 'vehículos'}${alertas ? ` · ${alertas} con alertas` : ''}`
            : 'Fichas por patente, costos y vencimientos'
        }
        action={
          <button type="button" onClick={() => setModal(true)} className="btn-primary w-full sm:w-auto">
            <Plus className="h-5 w-5" aria-hidden /> Agregar vehículo
          </button>
        }
      />
      <ConfigBanner />

      {todos.length > 0 && (
        <div className="glass sticky top-16 z-20 -mx-4 mb-5 border-b px-4 pb-2 pt-3 sm:top-[4.5rem] sm:mx-0 sm:rounded-2xl sm:border sm:p-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1" role="search">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setBusqueda('');
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                placeholder="Buscar patente, marca o modelo"
                aria-label="Buscar vehículo por patente, marca o modelo"
                aria-controls="flota-resultados"
                className="input pl-11 pr-12"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              )}
            </div>
            <UnidadFiltro
              value={unidad}
              onChange={setUnidad}
              excluir={sinVehiculos}
              sinPlazas
              className="sm:mx-0 sm:shrink-0 sm:overflow-visible sm:px-0 sm:pb-0"
            />
          </div>
          <div className="mt-1.5 flex min-h-6 items-center justify-between gap-3 text-sm sm:px-1.5">
            <p className="text-slate-600" aria-live="polite">
              {textoConteo(visibles.length, todos.length)}
            </p>
            {enVivo && (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Radio className="h-3.5 w-3.5" aria-hidden /> En vivo
              </span>
            )}
          </div>
        </div>
      )}

      {cargando && !data ? (
        <LoadingState texto="Cargando flota…" forma="tarjetas" />
      ) : error ? (
        <ErrorState mensaje={error} onRetry={() => void recargar()} />
      ) : todos.length === 0 ? (
        <Card>
          <EmptyState
            titulo="La flota está vacía"
            texto="Agregá el primer vehículo para seguir sus costos y vencimientos."
            action={
              <button type="button" onClick={() => setModal(true)} className="btn-primary">
                <Plus className="h-5 w-5" aria-hidden /> Agregar vehículo
              </button>
            }
          />
        </Card>
      ) : visibles.length === 0 ? (
        <Card>
          <EmptyState
            titulo={busqueda.trim() ? `Ningún vehículo coincide con “${busqueda.trim()}”` : `Sin vehículos en ${unidad}`}
            texto={
              busqueda.trim()
                ? `Probá con parte de la patente (ej. "ab123"), la marca o el modelo${unidad ? `, o buscá en todas las unidades` : ''}.`
                : 'Elegí otra unidad o agregá un vehículo.'
            }
            action={
              <button type="button" onClick={limpiarFiltros} className="btn-secondary">
                <X className="h-5 w-5" aria-hidden /> Limpiar búsqueda
              </button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {data?.errorMovs && <ErrorState mensaje={`Resultados económicos no disponibles: ${data.errorMovs}`} />}
          <Card className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
            <div>
              <p className="text-sm font-medium text-slate-500">Ingresos {filtrando ? 'de la selección' : 'de la flota'}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{formatMoneda(totalFlota.ingresos)}</p>
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500">Gastos {filtrando ? 'de la selección' : 'de la flota'}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{formatMoneda(totalFlota.gastos)}</p>
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500">Resultado neto</p>
              <p
                className={`mt-1 text-xl font-semibold tabular-nums ${
                  totalFlota.neto > 0 ? 'text-emerald-700' : totalFlota.neto < 0 ? 'text-rose-600' : ''
                }`}
              >
                {formatMoneda(totalFlota.neto)}
              </p>
            </div>
          </Card>
          <div id="flota-resultados" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibles.map((v) => (
              <VehiculoCard key={v.id} v={v} resultado={resultados.get(v.id) ?? RESULTADO_VACIO} />
            ))}
          </div>
        </div>
      )}

      <VehiculoModal abierto={modal} onClose={cerrarModal} onCreado={upsert} patentesExistentes={patentes} />
    </>
  );
}
