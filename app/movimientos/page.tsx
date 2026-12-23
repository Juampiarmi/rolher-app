'use client';

import { SEDES, partirFiltroUnidad } from '@/lib/sedes';
import { DesglosePlazas } from '@/components/DesglosePlazas';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Download, FileText, List, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import { Card, EmptyState, ErrorState, Field, LoadingState, PageHeader } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { UnidadFiltro } from '@/components/UnidadFiltro';
import { VehiculoCombobox } from '@/components/VehiculoCombobox';
import { MovimientoItem } from '@/components/movimientos/MovimientoItem';
import { MovimientoDetalle } from '@/components/movimientos/MovimientoDetalle';
import { TipoFiltro } from '@/components/movimientos/TipoFiltro';
import { Almanaque } from '@/components/movimientos/Almanaque';
import { InformeSheet } from '@/components/informe/InformeSheet';
import { fetchCuotas, fetchMovimientos, fetchVehiculos } from '@/lib/data';
import { entregarArchivo } from '@/lib/exportar';
import { formatFecha, formatMoneda } from '@/lib/format';
import {
  FILTROS_INICIALES,
  MEDIOS_FILTRO,
  PERIODO_LABEL,
  PERIODOS,
  categoriasDisponibles,
  filtrarMovimientos,
  filtrosAvanzadosActivos,
  hayFiltrosActivos,
  movimientosACsv,
  nombreArchivoCsv,
  ordenarMovimientos,
  patentePorId,
  rangoPeriodo,
  totalesMovimientos,
  type FiltrosMovimientos,
  type Periodo,
} from '@/lib/movimientos';
import { useAsync } from '@/lib/useAsync';
import { MEDIO_PAGO_LABEL, type Cuota, type MedioPago, type Movimiento, type Result, type Vehiculo } from '@/lib/types';
import { mostrarPatente } from '@/lib/validation';

const POR_PAGINA = 100;
const CLAVE_STORAGE = 'rolher:filtros-movimientos';
const CLAVE_VISTA = 'rolher:vista-movimientos';
type Vista = 'LISTA' | 'ALMANAQUE';

function vistaInicial(): Vista {
  const q = new URLSearchParams(window.location.search).get('vista');
  if (q === 'almanaque') return 'ALMANAQUE';
  if (q === 'lista') return 'LISTA';
  try {
    return sessionStorage.getItem(CLAVE_VISTA) === 'ALMANAQUE' ? 'ALMANAQUE' : 'LISTA';
  } catch {
    return 'LISTA';
  }
}

async function cargar(): Promise<Result<{ movs: Movimiento[]; vehiculos: Vehiculo[]; cuotas: Cuota[] }>> {
  const [m, v, c] = await Promise.all([fetchMovimientos(), fetchVehiculos(), fetchCuotas()]);
  if (m.error !== null) return { data: null, error: m.error };
  // Sin flota o sin cuotas igual se puede auditar: solo faltan patentes o avisos de cuotas.
  return {
    data: { movs: m.data, vehiculos: v.error === null ? v.data : [], cuotas: c.error === null ? c.data : [] },
    error: null,
  };
}

/** Filtros guardados en la pestaña + overrides por URL (?vehiculo=…&periodo=…&tipo=…&unidad=…). */
function filtrosIniciales(): FiltrosMovimientos {
  let base = FILTROS_INICIALES;
  try {
    const raw = sessionStorage.getItem(CLAVE_STORAGE);
    if (raw) base = { ...FILTROS_INICIALES, ...(JSON.parse(raw) as Partial<FiltrosMovimientos>) };
  } catch {
    /* storage no disponible: se usan los valores por defecto */
  }
  const q = new URLSearchParams(window.location.search);
  if (![...q.keys()].length) return base;
  const periodo = q.get('periodo');
  const tipo = q.get('tipo');
  return {
    ...FILTROS_INICIALES,
    vehiculo: q.get('vehiculo') ?? '',
    unidad: q.get('unidad') ?? '',
    periodo: PERIODOS.includes(periodo as Periodo) ? (periodo as Periodo) : FILTROS_INICIALES.periodo,
    tipo: tipo === 'INGRESO' || tipo === 'EGRESO' ? tipo : 'TODOS',
  };
}

const chipClase = (on: boolean) =>
  `chip ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'}`;

export default function MovimientosPage() {
  const { data, error, cargando, recargar } = useAsync(cargar);
  const [f, setF] = useState<FiltrosMovimientos>(FILTROS_INICIALES);
  /** Unidad sin la plaza ("UBER:SALTA" → "UBER"): la flota no se divide por plaza. */
  const unidadBase = partirFiltroUnidad(f.unidad).unidad ?? '';
  const [listo, setListo] = useState(false);
  const [panel, setPanel] = useState(false);
  const [limite, setLimite] = useState(POR_PAGINA);
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<Movimiento | null>(null);
  const [confirmacion, setConfirmacion] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>('LISTA');
  const [informe, setInforme] = useState(false);

  useEffect(() => {
    setF(filtrosIniciales());
    setVista(vistaInicial());
    setListo(true);
  }, []);

  const cambiarVista = (v: Vista) => {
    setVista(v);
    try {
      sessionStorage.setItem(CLAVE_VISTA, v);
    } catch {
      /* ignorado */
    }
  };
  const almanaque = vista === 'ALMANAQUE';

  useEffect(() => {
    if (!listo) return;
    try {
      sessionStorage.setItem(CLAVE_STORAGE, JSON.stringify(f));
    } catch {
      /* ignorado */
    }
    setLimite(POR_PAGINA);
  }, [f, listo]);

  const set = <K extends keyof FiltrosMovimientos>(k: K, v: FiltrosMovimientos[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const limpiar = () => setF(FILTROS_INICIALES);

  const movs = useMemo(() => data?.movs ?? [], [data]);
  const vehiculos = useMemo(() => data?.vehiculos ?? [], [data]);
  const patentes = useMemo(() => patentePorId(vehiculos), [vehiculos]);
  const rango = useMemo(() => rangoPeriodo(f), [f]);
  const filtrados = useMemo(() => ordenarMovimientos(filtrarMovimientos(movs, f, patentes)), [movs, f, patentes]);
  const totales = useMemo(() => totalesMovimientos(filtrados), [filtrados]);
  /** Con "UBER (Total)" elegido: ingresos, egresos y neto de cada plaza. */
  const plazas = useMemo(() => {
    const { unidad, sede } = partirFiltroUnidad(f.unidad);
    if (unidad !== 'UBER' || sede !== null) return null;
    return SEDES.map((s) => {
      const t = totalesMovimientos(filtrados.filter((m) => m.sede === s));
      return { sede: s, ingresos: t.ingresos, egresos: t.egresos, resultado: t.neto, cantidad: t.cantidad };
    });
  }, [f.unidad, filtrados]);
  // En el almanaque el período lo da el mes navegado: se aplican todos los filtros menos el período.
  const sinPeriodo = useMemo(
    () => filtrarMovimientos(movs, { ...f, periodo: 'TODO', desde: '', hasta: '' }, patentes),
    [movs, f, patentes],
  );
  const categorias = useMemo(() => {
    const lista = categoriasDisponibles(movs, f.tipo);
    return f.categoria && !lista.includes(f.categoria) ? [f.categoria, ...lista] : lista;
  }, [movs, f.tipo, f.categoria]);
  const vehiculosOpciones = useMemo(
    () => vehiculos.filter((v) => !unidadBase || v.unidad === unidadBase || v.id === f.vehiculo),
    [vehiculos, unidadBase, f.vehiculo],
  );
  const cuotasSeleccionado = useMemo(
    () => (seleccionado ? (data?.cuotas ?? []).filter((c) => c.movimiento_id === seleccionado.id) : []),
    [seleccionado, data],
  );
  const nAvanzados = filtrosAvanzadosActivos(f) - (almanaque && f.periodo !== FILTROS_INICIALES.periodo ? 1 : 0);
  const activos = hayFiltrosActivos(f);

  const textoPeriodo =
    rango.desde && rango.hasta
      ? rango.desde === rango.hasta
        ? formatFecha(rango.desde)
        : `${formatFecha(rango.desde)} – ${formatFecha(rango.hasta)}`
      : rango.desde
        ? `desde ${formatFecha(rango.desde)}`
        : rango.hasta
          ? `hasta ${formatFecha(rango.hasta)}`
          : 'todas las fechas';

  // Chips removibles de filtros avanzados activos (visibles con el panel cerrado).
  const chips: { key: string; label: string; quitar: () => void }[] = [];
  if (!almanaque && f.periodo !== FILTROS_INICIALES.periodo)
    chips.push({ key: 'periodo', label: PERIODO_LABEL[f.periodo], quitar: () => setF((p) => ({ ...p, periodo: 'MES', desde: '', hasta: '' })) });
  if (f.medio) chips.push({ key: 'medio', label: MEDIO_PAGO_LABEL[f.medio], quitar: () => set('medio', '') });
  if (f.categoria) chips.push({ key: 'cat', label: f.categoria, quitar: () => set('categoria', '') });
  if (f.vehiculo)
    chips.push({
      key: 'veh',
      label: patentes.get(f.vehiculo) ? mostrarPatente(patentes.get(f.vehiculo)!) : 'Vehículo',
      quitar: () => set('vehiculo', ''),
    });
  if (f.texto.trim()) chips.push({ key: 'txt', label: `“${f.texto.trim()}”`, quitar: () => set('texto', '') });

  async function exportar() {
    if (!filtrados.length) return;
    setExportando(true);
    setAviso(null);
    try {
      const r = await entregarArchivo(movimientosACsv(filtrados, patentes), nombreArchivoCsv(f));
      if (r === 'descargado') setAviso(`CSV descargado con ${filtrados.length} movimientos.`);
    } catch {
      setAviso('No se pudo generar el archivo. Intentá de nuevo.');
    } finally {
      setExportando(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Movimientos"
        subtitle="Tocá un movimiento para ver su detalle, editarlo o eliminarlo"
        action={
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="button" onClick={() => setInforme(true)} className="btn-secondary order-last h-12 px-4 text-sm sm:order-first">
            <FileText className="h-4 w-4" aria-hidden /> Informes / Contador
          </button>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/60 p-1" role="radiogroup" aria-label="Vista">
            {(
              [
                ['LISTA', 'Lista', List],
                ['ALMANAQUE', 'Almanaque', CalendarDays],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={vista === v}
                onClick={() => cambiarVista(v)}
                className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
                  vista === v ? 'bg-white text-slate-900 shadow-card' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          </div>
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

      {/* Filtros principales: siempre a la vista */}
      <div className="space-y-3">
        <TipoFiltro value={f.tipo} onChange={(v) => setF((p) => ({ ...p, tipo: v, categoria: '' }))} />
        <UnidadFiltro value={f.unidad} onChange={(v) => set('unidad', v)} />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPanel((v) => !v)}
            aria-expanded={panel}
            aria-controls="panel-filtros"
            className={`inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
              panel || nAvanzados ? 'border-slate-900 bg-white text-slate-900' : 'border-slate-200/80 bg-white text-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            Más filtros
            {nAvanzados > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-slate-900 px-1.5 text-xs text-white tabular-nums">
                {nAvanzados}
              </span>
            )}
          </button>
          {activos && (
            <button type="button" onClick={limpiar} className="inline-flex h-11 items-center gap-1.5 px-2 text-sm font-medium text-slate-600 hover:text-slate-900">
              <X className="h-4 w-4" aria-hidden /> Limpiar filtros
            </button>
          )}
        </div>

        {!panel && chips.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={c.quitar}
                className="inline-flex h-11 max-w-full items-center gap-1.5 rounded-full bg-slate-900/5 pl-3.5 pr-3 text-sm text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-900/10"
                aria-label={`Quitar filtro ${c.label}`}
              >
                <span className="truncate">{c.label}</span>
                <X className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </button>
            ))}
          </div>
        )}

        {panel && (
          <Card className="p-4 sm:p-5">
            <div id="panel-filtros" className="space-y-5">
              <Field label="Buscar" htmlFor="buscar">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    id="buscar"
                    type="search"
                    enterKeyHint="search"
                    placeholder="nafta, lavadero, turno, contador…"
                    value={f.texto}
                    onChange={(e) => set('texto', e.target.value)}
                    className="input pl-10 pr-11"
                  />
                  {f.texto && (
                    <button type="button" onClick={() => set('texto', '')} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 hover:text-slate-700" aria-label="Borrar búsqueda">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </Field>

              {almanaque ? (
                <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                  En el almanaque el período lo elegís navegando entre meses.
                </p>
              ) : (
              <fieldset>
                <legend className="label">Período</legend>
                <div className="flex flex-wrap gap-2">
                  {PERIODOS.map((p) => (
                    <button key={p} type="button" aria-pressed={f.periodo === p} onClick={() => set('periodo', p)} className={chipClase(f.periodo === p)}>
                      {PERIODO_LABEL[p]}
                    </button>
                  ))}
                </div>
                {f.periodo === 'RANGO' && (
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Desde" htmlFor="desde">
                      <input id="desde" type="date" value={f.desde} max={f.hasta || undefined} onChange={(e) => set('desde', e.target.value)} className="input" />
                    </Field>
                    <Field label="Hasta" htmlFor="hasta" error={rango.error ?? undefined}>
                      <input
                        id="hasta"
                        type="date"
                        value={f.hasta}
                        min={f.desde || undefined}
                        onChange={(e) => set('hasta', e.target.value)}
                        className={`input ${rango.error ? 'input-error' : ''}`}
                      />
                    </Field>
                  </div>
                )}
              </fieldset>
              )}

              <fieldset>
                <legend className="label">Medio de pago</legend>
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed={!f.medio} onClick={() => set('medio', '')} className={chipClase(!f.medio)}>
                    Todos
                  </button>
                  {MEDIOS_FILTRO.map((m) => (
                    <button key={m} type="button" aria-pressed={f.medio === m} onClick={() => set('medio', m as MedioPago)} className={chipClase(f.medio === m)}>
                      {MEDIO_PAGO_LABEL[m]}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Categoría" htmlFor="categoria">
                  <select id="categoria" value={f.categoria} onChange={(e) => set('categoria', e.target.value)} className="input">
                    <option value="">Todas las categorías</option>
                    {categorias.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Patente / vehículo" htmlFor="vehiculo">
                  <VehiculoCombobox
                    id="vehiculo"
                    value={f.vehiculo}
                    onChange={(v) => set('vehiculo', v)}
                    vehiculos={vehiculosOpciones}
                    etiquetaVacia="Todos los vehículos"
                    unidad={unidadBase || undefined}
                  />
                </Field>
              </div>

              <button type="button" onClick={() => setPanel(false)} className="btn-primary w-full sm:w-auto">
                <Check className="h-5 w-5" aria-hidden />
                {almanaque ? 'Ver almanaque' : `Ver ${filtrados.length} ${filtrados.length === 1 ? 'movimiento' : 'movimientos'}`}
              </button>
            </div>
          </Card>
        )}
      </div>

      <div className="mt-5">
        {cargando && !data ? (
          <LoadingState texto="Cargando movimientos…" />
        ) : error ? (
          <ErrorState mensaje={error} onRetry={() => void recargar()} />
        ) : almanaque ? (
          <Almanaque movs={sinPeriodo} patentes={patentes} onAbrir={setSeleccionado} />
        ) : (
          <div className="space-y-4">
            {/* Resumen de lo filtrado */}
            <Card className="p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900" aria-live="polite">
                    Mostrando <span className="tabular-nums">{totales.cantidad}</span> {totales.cantidad === 1 ? 'movimiento' : 'movimientos'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {PERIODO_LABEL[f.periodo]} · {textoPeriodo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void exportar()}
                  disabled={!filtrados.length || exportando}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200/80 bg-white px-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                >
                  {exportando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                  Exportar CSV / Excel
                </button>
              </div>

              {f.tipo === 'TODOS' ? (
                <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-3 sm:gap-4">
                  {[
                    { label: 'Ingresos', valor: `+${formatMoneda(totales.ingresos)}`, color: 'text-teal-700' },
                    { label: 'Egresos', valor: `−${formatMoneda(totales.egresos)}`, color: 'text-orange-700' },
                    { label: 'Neto', valor: formatMoneda(totales.neto), color: totales.neto < 0 ? 'text-rose-600' : 'text-slate-900' },
                  ].map((t) => (
                    <div key={t.label} className="flex items-baseline justify-between gap-3 sm:block">
                      <dt className="text-sm font-medium text-slate-500 sm:text-xs">{t.label}</dt>
                      <dd className={`text-base font-semibold tabular-nums sm:text-lg ${t.color}`}>{t.valor}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-sm font-medium text-slate-600">Subtotal {f.tipo === 'INGRESO' ? 'ingresos' : 'egresos'}</span>
                  <span className={`text-2xl font-semibold tabular-nums ${f.tipo === 'INGRESO' ? 'text-teal-700' : 'text-orange-700'}`}>
                    {f.tipo === 'INGRESO' ? '+' : '−'}
                    {formatMoneda(f.tipo === 'INGRESO' ? totales.ingresos : totales.egresos)}
                  </span>
                </div>
              )}
              {plazas && totales.cantidad > 0 && <DesglosePlazas filas={plazas} className="mt-4 border-t border-slate-100 pt-4" />}
              {aviso && <p className="mt-3 text-xs text-slate-500" role="status">{aviso}</p>}
            </Card>

            <Card>
              {filtrados.length === 0 ? (
                <EmptyState
                  titulo={movs.length ? 'Ningún movimiento coincide con los filtros' : 'Todavía no hay movimientos'}
                  texto={movs.length ? 'Probá ampliar el período o quitar algún filtro.' : 'Registrá el primero desde Carga Rápida.'}
                  action={
                    activos ? (
                      <button type="button" onClick={limpiar} className="btn-secondary">
                        Limpiar filtros
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <ul className="divide-y divide-slate-100">
                    {filtrados.slice(0, limite).map((m) => (
                      <MovimientoItem
                        key={m.id}
                        m={m}
                        patente={m.vehiculo_id ? patentes.get(m.vehiculo_id) : null}
                        onAbrir={setSeleccionado}
                      />
                    ))}
                  </ul>
                  {filtrados.length > limite && (
                    <div className="border-t border-slate-100 p-3">
                      <button type="button" onClick={() => setLimite((l) => l + POR_PAGINA)} className="btn-secondary w-full">
                        Mostrar más ({filtrados.length - limite} restantes)
                      </button>
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>
        )}
      </div>

      <InformeSheet abierto={informe} onClose={() => setInforme(false)} unidadInicial={f.unidad} />

      <MovimientoDetalle
        movimiento={seleccionado}
        cuotas={cuotasSeleccionado}
        vehiculos={vehiculos}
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
