'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BadgeCheck, Banknote, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, FileUp, FilterX, Inbox, Lock, NotebookPen, Pencil, Plus, Search, SearchX, Send, Smartphone, Trash2, Wallet, X } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/ui';
import { GEA_VIDRIO, GEA_VIDRIO_BASE } from '@/components/hotel/GeaMarca';
import { Desplegable, EstadoVacio, GeaToast, Vidrio } from '@/components/hotel/GeaUi';
import { MovimientoInternoSheet } from '@/components/hotel/MovimientoInternoSheet';
import { DeclararSheet } from '@/components/hotel/DeclararSheet';
import { ImportarSheet } from '@/components/hotel/ImportarSheet';
import { DeclararDiaSheet } from '@/components/hotel/DeclararDiaSheet';
import { ArqueoCaja } from '@/components/hotel/ArqueoCaja';
import { NovedadSheet, type CierreRef } from '@/components/hotel/NovedadSheet';
import { PendientesBar } from '@/components/hotel/PendientesBar';
import { IngresosDiarios, MixCanales } from '@/components/hotel/ResumenGraficos';
import { eliminarMovimientoInterno, fetchMovimientosInternos, fetchNovedades, resolverNovedad, SIN_MIGRACION_NOVEDADES } from '@/lib/hotelData';
import {
  bloquesDelDia,
  cajaACsv,
  claveCierre,
  claveNovedad,
  coincideBusqueda,
  novedadActiva,
  MEDIOS_DIGITALES,
  porDia,
  privadosDelDia,
  resumenMes,
  saldoPorCanal,
  subtotalVista,
  totalesCaja,
  TURNO_RECEPCION_LABEL,
  type MovimientoInterno,
  type Novedad,
  type ResumenMes,
  type SaldoCanal,
  type SaldoPorCanal,
  type TotalesCaja,
  type VistaTipo,
} from '@/lib/hotel';
import { claveMes, formatFecha, formatMoneda, hoyISO, sumarDias } from '@/lib/format';
import { etiquetaDiaLarga, etiquetaMesLarga, moverMes } from '@/lib/almanaque';
import { entregarArchivo } from '@/lib/exportar';
import { useAsync } from '@/lib/useAsync';
import { MEDIOS_PAGO, MEDIO_PAGO_LABEL } from '@/lib/types';

type Filtro = 'TODOS' | 'PRIVADO' | 'DECLARADO';
const FILTROS: { v: Filtro; label: string }[] = [
  { v: 'TODOS', label: 'Todos' },
  { v: 'PRIVADO', label: 'Privados' },
  { v: 'DECLARADO', label: 'Declarados' },
];

const rangoMes = (mes: string) => ({ desde: `${mes}-01`, hasta: sumarDias(`${moverMes(mes, 1)}-01`, -1) });
const signo = (m: MovimientoInterno) => (m.tipo === 'INGRESO' ? m.monto : -m.monto);

function Totales({ t, compacto = false }: { t: TotalesCaja; compacto?: boolean }) {
  return (
    <dl className={`grid grid-cols-3 gap-2 ${compacto ? 'text-sm' : ''}`}>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-slate-500">Ingresos</dt>
        <dd className="truncate font-semibold tabular-nums text-emerald-700">{formatMoneda(t.ingresos)}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-slate-500">Egresos</dt>
        <dd className="truncate font-semibold tabular-nums text-orange-700">{formatMoneda(t.egresos)}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-slate-500">Saldo</dt>
        <dd className={`truncate font-semibold tabular-nums ${t.saldo < 0 ? 'text-rose-600' : 'text-slate-900'}`}>{formatMoneda(t.saldo)}</dd>
      </div>
      {t.retiros > 0 && !compacto && (
        <p className="col-span-3 text-xs text-slate-500">Los egresos incluyen {formatMoneda(t.retiros)} de retiros de socio.</p>
      )}
    </dl>
  );
}

const VISTAS: { v: VistaTipo; label: string }[] = [
  { v: 'TODOS', label: 'Todos' },
  { v: 'INGRESO', label: 'Ingresos' },
  { v: 'EGRESO', label: 'Egresos' },
];

const montoClase = (n: number) => (n < 0 ? 'text-rose-600' : 'text-slate-900');

/** Saldo del mes discriminado: total, efectivo del cajón y plataforma / Mercado Pago. */
function SaldoHero({ s, mes }: { s: SaldoPorCanal; mes: string }) {
  const digitales = MEDIOS_DIGITALES.filter((m) => s.porMedio[m].ingresos || s.porMedio[m].egresos);
  const linea = (c: SaldoCanal) => (
    <p className="mt-1 flex flex-wrap gap-x-1.5 text-xs tabular-nums text-stone-500">
      <span className="whitespace-nowrap text-emerald-700">+{formatMoneda(c.ingresos)}</span>
      <span className="whitespace-nowrap text-orange-700">−{formatMoneda(c.egresos)}</span>
    </p>
  );
  return (
    <section aria-label={`Saldo de ${etiquetaMesLarga(mes)}`} className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      <div className="tarjeta-hero hero-gea relative col-span-2 min-w-0 overflow-hidden rounded-2xl border p-4 lg:col-span-1">
        <span className="absolute inset-x-0 top-0 h-1 bg-gea-rosa" aria-hidden />
        {/* Brillo sutil: da profundidad sin competir con el monto. */}
        <span className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#ffffff1a] blur-2xl" aria-hidden />
        <span className="pointer-events-none absolute inset-x-0 top-1 h-px bg-gradient-to-r from-transparent via-[#ffffff40] to-transparent" aria-hidden />
        <p className="flex items-center gap-1.5 text-sm font-medium text-[color:var(--hero-suave)]">
          <Wallet className="h-4 w-4" aria-hidden /> Saldo total · <span className="first-letter:uppercase">{etiquetaMesLarga(mes)}</span>
        </p>
        <p className={`mt-1 truncate text-3xl font-semibold tracking-tight tabular-nums ${s.total < 0 ? 'text-[color:var(--hero-negativo)]' : 'text-[color:var(--hero-tinta)]'}`}>
          {formatMoneda(s.total)}
        </p>
        <p className="mt-1 text-xs tabular-nums text-[color:var(--hero-tenue)]">
          Efectivo {formatMoneda(s.efectivo.saldo)} + digital {formatMoneda(s.digital.saldo)}
        </p>
      </div>
      <div className={`min-w-0 p-4 ${GEA_VIDRIO}`}>
        <p className="flex items-center gap-1.5 text-sm font-medium text-stone-600">
          <Banknote className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">Efectivo</span>
        </p>
        <p className={`mt-1 truncate text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ${montoClase(s.efectivo.saldo)}`}>{formatMoneda(s.efectivo.saldo)}</p>
        {linea(s.efectivo)}
      </div>
      <div className={`min-w-0 p-4 ${GEA_VIDRIO}`}>
        <p className="flex items-center gap-1.5 text-sm font-medium text-stone-600">
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">Digital / MP</span>
        </p>
        <p className={`mt-1 truncate text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ${montoClase(s.digital.saldo)}`}>{formatMoneda(s.digital.saldo)}</p>
        {linea(s.digital)}
        <p className="mt-0.5 truncate text-xs text-stone-500" title="Mercado Pago, transferencia y tarjeta">
          {digitales.length ? digitales.map((m) => `${MEDIO_PAGO_LABEL[m]} ${formatMoneda(s.porMedio[m].saldo)}`).join(' · ') : 'MP, transferencia y tarjeta'}
        </p>
      </div>
    </section>
  );
}

const pct = (n: number, total: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '—');
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Barra de proporción fina (decorativa: el porcentaje ya está escrito al lado). */
function Barra({ valor, total, tono }: { valor: number; total: number; tono: string }) {
  const ancho = total > 0 ? Math.min(100, Math.max(2, (valor / total) * 100)) : 0;
  return (
    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-stone-200/70" aria-hidden>
      <div className={`h-full rounded-full ${tono}`} style={{ width: `${ancho}%` }} />
    </div>
  );
}

/** Resumen mensual (equivale a la hoja "Resumen mensual" de la planilla, con promedios por día real). */
function ResumenMensual({ r, mes, diario }: { r: ResumenMes; mes: string; diario: readonly number[] }) {
  const medios = MEDIOS_PAGO.filter((m) => r.ingresosPorMedio[m] > 0);
  // Los retiros de socio son gastos personales: van aparte para no inflar el % de gastos del hotel.
  const operativos = r.egresosPorCategoria.filter((c) => !c.retiro);
  const retiros = r.egresosPorCategoria.filter((c) => c.retiro);
  const totalOperativo = operativos.reduce((a, c) => a + c.monto, 0);
  const totalRetiros = retiros.reduce((a, c) => a + c.monto, 0);
  return (
    <Vidrio className="p-4 sm:p-5">
      <h3 className="text-base font-semibold first-letter:uppercase text-slate-900">Resumen de {etiquetaMesLarga(mes)}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {medios.map((m) => (
          <div key={m} className="min-w-0">
            <dt className="text-xs font-medium tabular-nums text-slate-500">
              {MEDIO_PAGO_LABEL[m]} · {pct(r.ingresosPorMedio[m], r.ingresos)}
            </dt>
            <dd className="truncate font-semibold tabular-nums text-slate-900">{formatMoneda(r.ingresosPorMedio[m])}</dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="text-xs font-medium text-slate-500">Turnos vendidos</dt>
          <dd className="font-semibold tabular-nums text-slate-900">{r.turnos.toLocaleString('es-AR')}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium tabular-nums text-slate-500">Promedio diario ({r.dias} días)</dt>
          <dd className="truncate font-semibold tabular-nums text-slate-900">{formatMoneda(Math.round(r.promedioDiario))}</dd>
        </div>
        {r.mejorDia && (
          <div className="min-w-0">
            <dt className="text-xs font-medium tabular-nums text-slate-500">Mejor día · {fechaCorta(r.mejorDia.fecha)}</dt>
            <dd className="truncate font-semibold tabular-nums text-emerald-700">{formatMoneda(r.mejorDia.monto)}</dd>
          </div>
        )}
        {r.peorDia && (
          <div className="min-w-0">
            <dt className="text-xs font-medium tabular-nums text-slate-500">Día más flojo · {fechaCorta(r.peorDia.fecha)}</dt>
            <dd className="truncate font-semibold tabular-nums text-slate-700">{formatMoneda(r.peorDia.monto)}</dd>
          </div>
        )}
      </dl>

      {r.ingresos > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-5 border-t border-slate-200/60 pt-4 lg:grid-cols-2 lg:gap-8">
          <MixCanales efectivo={r.ingresosPorMedio.EFECTIVO} digital={r.ingresos - r.ingresosPorMedio.EFECTIVO} />
          <IngresosDiarios mes={mes} diario={diario} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h4 className="mb-2.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-slate-700">
            Ingresos por recepcionista
            <span className="text-xs font-medium tabular-nums text-slate-500">{formatMoneda(r.ingresos)}</span>
          </h4>
          {r.porRecepcionista.length ? (
            <ul className="space-y-3">
              {r.porRecepcionista.map((x) => (
                <li key={x.nombre}>
                  <div className="flex items-baseline gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate text-slate-800">{x.nombre}</span>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500">{x.turnos ? `${x.turnos} turnos` : '—'}</span>
                    <span className="shrink-0 text-right font-medium tabular-nums text-slate-900">{formatMoneda(x.ingresos)}</span>
                    <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-500">{pct(x.ingresos, r.ingresos)}</span>
                  </div>
                  <Barra valor={x.ingresos} total={r.ingresos} tono="bg-gea-grafito/70" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Cargá los cierres con recepcionista para ver el ranking.</p>
          )}
        </div>
        <div className="min-w-0">
          <h4 className="mb-2.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-slate-700">
            Gastos operativos por categoría
            <span className="text-xs font-medium tabular-nums text-slate-500">{formatMoneda(totalOperativo)}</span>
          </h4>
          {operativos.length ? (
            <ul className="space-y-3">
              {operativos.map((c) => (
                <li key={c.categoria}>
                  <div className="flex items-baseline gap-3 text-sm">
                    <span className="min-w-0 flex-1 break-words text-slate-800">{c.categoria}</span>
                    <span className="shrink-0 text-right font-medium tabular-nums text-slate-900">{formatMoneda(c.monto)}</span>
                    <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-500">{pct(c.monto, totalOperativo)}</span>
                  </div>
                  <Barra valor={c.monto} total={totalOperativo} tono="bg-orange-600/60" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Sin gastos operativos en el mes.</p>
          )}
          {totalRetiros > 0 && (
            <div className="mt-4 rounded-xl border border-gea-borde/80 bg-gea-lino/70 px-3.5 py-3">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-stone-800">Retiro de socio</span>
                <span className="shrink-0 font-semibold tabular-nums text-stone-800">{formatMoneda(totalRetiros)}</span>
              </div>
              <p className="mt-0.5 text-xs text-stone-500">Gasto personal: no es gasto del hotel y no entra en los porcentajes de arriba.</p>
            </div>
          )}
        </div>
      </div>
    </Vidrio>
  );
}

export function CajaInterna() {
  const hoy = hoyISO();
  const [mes, setMes] = useState(claveMes(hoy));
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [vista, setVista] = useState<VistaTipo>('TODOS');
  const [form, setForm] = useState<{ abierto: boolean; editar: MovimientoInterno | null }>({ abierto: false, editar: null });
  const [declarar, setDeclarar] = useState<MovimientoInterno | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);
  const [importar, setImportar] = useState(false);
  const [declararDia, setDeclararDia] = useState<string | null>(null);
  /** Días abiertos o cerrados a mano; el resto sigue el default (hoy o el más reciente abierto). */
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [busqueda, setBusqueda] = useState('');
  const [novedades, setNovedades] = useState<Novedad[]>([]);
  const [sinMigNovedades, setSinMigNovedades] = useState(false);
  const [notaDe, setNotaDe] = useState<CierreRef | null>(null);
  /** Filas recién declaradas: destellan un instante para confirmar a la vista. */
  const [destellos, setDestellos] = useState<ReadonlySet<string>>(new Set());
  const destellar = (ids: string[]) => {
    if (!ids.length) return;
    setDestellos((d) => new Set([...d, ...ids]));
    setTimeout(() => setDestellos((d) => new Set([...d].filter((x) => !ids.includes(x)))), 1700);
  };
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);

  const cargar = useCallback(() => {
    const { desde, hasta } = rangoMes(mes);
    return fetchMovimientosInternos(desde, hasta);
  }, [mes]);
  const { data, setData, error, cargando, recargar } = useAsync(cargar);
  // useAsync ya carga al montar; al cambiar de mes se vuelve a pedir.
  const mesCargado = useRef(mes);
  useEffect(() => {
    if (mesCargado.current === mes) return;
    mesCargado.current = mes;
    void recargar();
  }, [mes, recargar]);

  // Novedades del mes + pendientes abiertos. Si falla, la caja sigue funcionando sin notas.
  useEffect(() => {
    let vigente = true;
    const { desde, hasta } = rangoMes(mes);
    void fetchNovedades(desde, hasta).then((res) => {
      if (!vigente || res.error !== null) return;
      setSinMigNovedades(res.data.sinMigracion);
      setNovedades(res.data.novedades);
    });
    return () => {
      vigente = false;
    };
  }, [mes]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const movs = useMemo(() => data ?? [], [data]);
  const totMes = useMemo(() => totalesCaja(movs), [movs]);
  const totHoy = useMemo(() => totalesCaja(movs.filter((m) => m.fecha === hoy)), [movs, hoy]);
  const porEstado = useMemo(() => (filtro === 'TODOS' ? movs : movs.filter((m) => m.estado === filtro)), [movs, filtro]);
  const novPorClave = useMemo(() => new Map(novedades.map((n) => [claveNovedad(n), n])), [novedades]);
  const notaDeMov = useCallback(
    (m: MovimientoInterno) => (m.tipo === 'INGRESO' && m.turno_recepcion ? novPorClave.get(claveCierre(m.fecha, m.turno_recepcion, m.recepcionista)) : undefined),
    [novPorClave],
  );
  const buscando = busqueda.trim().length > 0;
  const porBusqueda = useMemo(
    () => (buscando ? porEstado.filter((m) => coincideBusqueda(m, busqueda, notaDeMov(m)?.texto)) : porEstado),
    [porEstado, busqueda, buscando, notaDeMov],
  );
  const visibles = useMemo(() => (vista === 'TODOS' ? porBusqueda : porBusqueda.filter((m) => m.tipo === vista)), [porBusqueda, vista]);
  const subtotal = useMemo(() => subtotalVista(porBusqueda, vista), [porBusqueda, vista]);
  const cuentaTipo = useMemo(
    () => ({ TODOS: porBusqueda.length, INGRESO: porBusqueda.filter((m) => m.tipo === 'INGRESO').length, EGRESO: porBusqueda.filter((m) => m.tipo === 'EGRESO').length }),
    [porBusqueda],
  );
  const pendientes = useMemo(
    () => novedades.filter(novedadActiva).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.turno_recepcion.localeCompare(b.turno_recepcion)),
    [novedades],
  );
  const avisoNovedades = sinMigNovedades ? SIN_MIGRACION_NOVEDADES : null;
  const aplicarNovedad = (r: { nov: Novedad | null; borrada?: string } | { error: string }) => {
    if ('error' in r) return setAviso({ tono: 'error', texto: r.error });
    setNovedades((prev) => {
      const sin = prev.filter((n) => n.id !== r.borrada && n.id !== r.nov?.id && (!r.nov || claveNovedad(n) !== claveNovedad(r.nov)));
      return r.nov ? [...sin, r.nov] : sin;
    });
  };
  async function resolverPendiente(n: Novedad): Promise<string | null> {
    const res = await resolverNovedad(n.id);
    if (res.error !== null) return res.error;
    // Deja ver el tachado antes de sacarla de la lista.
    await new Promise((ok) => setTimeout(ok, 550));
    setNovedades((prev) => prev.map((x) => (x.id === n.id ? { ...x, resuelta_at: new Date().toISOString() } : x)));
    setAviso({ tono: 'ok', texto: `Pendiente resuelta ✓ · ${n.texto.length > 60 ? `${n.texto.slice(0, 57)}…` : n.texto}` });
    return null;
  }
  const canales = useMemo(() => saldoPorCanal(movs), [movs]);
  const dias = useMemo(() => porDia(visibles), [visibles]);
  const resumen = useMemo(() => resumenMes(movs), [movs]);
  /** Ingresos de cada día del mes (índice 0 = día 1), para el mini gráfico del resumen. */
  const diario = useMemo(() => {
    const [a, m] = mes.split('-').map(Number);
    const dias = new Date(a ?? 2000, m ?? 1, 0).getDate();
    const v = Array.from({ length: dias }, () => 0);
    for (const x of movs) {
      const d = Number(x.fecha.slice(8, 10));
      if (x.tipo === 'INGRESO' && x.fecha.startsWith(mes) && d >= 1 && d <= dias) v[d - 1] = (v[d - 1] ?? 0) + x.monto;
    }
    return v;
  }, [movs, mes]);
  /** Lo que falta declarar, separado en ingresos y egresos (no se mezclan en un solo número). */
  const puente = useMemo(() => {
    const r = { ingresos: 0, egresos: 0, nIngresos: 0, nEgresos: 0, dias: 0 };
    const dias = new Set<string>();
    for (const m of movs) {
      if (m.estado !== 'PRIVADO') continue;
      dias.add(m.fecha);
      if (m.tipo === 'INGRESO') {
        r.ingresos += m.monto;
        r.nIngresos++;
      } else {
        r.egresos += m.monto;
        r.nEgresos++;
      }
    }
    r.dias = dias.size;
    return r;
  }, [movs]);
  /** Días con egresos y $0 de ingresos (sin cierres de recepción), sobre todo lo cargado ese día. */
  const diasSinCierres = useMemo(() => {
    const t = new Map<string, { i: number; e: number }>();
    for (const m of movs) {
      const x = t.get(m.fecha) ?? { i: 0, e: 0 };
      if (m.tipo === 'INGRESO') x.i += m.monto;
      else x.e += m.monto;
      t.set(m.fecha, x);
    }
    return new Set([...t].filter(([, x]) => x.i === 0 && x.e > 0).map(([f]) => f));
  }, [movs]);
  const esMesActual = mes === claveMes(hoy);
  const diaPorDefecto = dias.find((d) => d.fecha === hoy)?.fecha ?? dias[0]?.fecha;
  // Con búsqueda activa, todos los días con coincidencias se abren solos.
  const estaAbierto = (f: string) => buscando || (abiertos[f] ?? f === diaPorDefecto);
  const todosAbiertos = dias.length > 0 && dias.every((d) => estaAbierto(d.fecha));
  const privadosDia = useMemo(() => (declararDia ? privadosDelDia(visibles.filter((m) => m.fecha === declararDia)) : []), [declararDia, visibles]);
  useEffect(() => setAbiertos({}), [mes]);

  const reemplazar = (filas: MovimientoInterno[], nuevo: boolean) => {
    const primera = filas[0];
    if (!primera) return;
    if (claveMes(primera.fecha) !== mes) {
      // Se cargó en otro mes: se navega ahí para que se vea.
      setMes(claveMes(primera.fecha));
    } else {
      setData((prev) => {
        const ids = new Set(filas.map((f) => f.id));
        return nuevo ? [...filas, ...(prev ?? [])] : (prev ?? []).map((x) => (ids.has(x.id) ? filas.find((f) => f.id === x.id)! : x));
      });
    }
    const total = filas.reduce((a, f) => a + f.monto, 0);
    setAviso({
      tono: 'ok',
      texto: !nuevo
        ? 'Cambios guardados.'
        : primera.turno_recepcion
          ? `Cierre del turno ${TURNO_RECEPCION_LABEL[primera.turno_recepcion].toLowerCase()} guardado: ${formatMoneda(total)}.`
          : `Guardado en la caja interna: ${primera.categoria} ${formatMoneda(total)}.`,
    });
  };

  function acciones(m: MovimientoInterno, etiqueta: string) {
    const declarado = m.estado === 'DECLARADO';
    return (
      <>
        {declarado ? (
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
              <BadgeCheck className="h-4 w-4" aria-hidden /> Declarado ✓
            </span>
            <span className="text-slate-500">
              En RolHer {formatMoneda(m.monto_declarado ?? m.monto)}
              {m.declarado_at ? ` · ${formatFecha(m.declarado_at.slice(0, 10))}` : ''}
            </span>
          </p>
        ) : borrando === m.id ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2" role="group" aria-label="Confirmar eliminación">
            <span className="text-sm font-medium text-rose-700">¿Eliminar este movimiento?</span>
            <button type="button" onClick={() => void eliminar(m)} className="btn h-11 bg-rose-600 px-4 text-sm text-white hover:bg-rose-700">
              Sí, eliminar
            </button>
            <button type="button" onClick={() => setBorrando(null)} className="btn-secondary h-11 px-4 text-sm">
              No
            </button>
          </div>
        ) : (
          <div className="mt-2.5 flex items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
              <Lock className="h-3.5 w-3.5" aria-hidden /> Privado
            </span>
            <button
              type="button"
              onClick={() => setDeclarar(m)}
              className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 text-sm font-semibold text-teal-800 transition hover:bg-teal-100 sm:flex-none"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">Declarar en RolHer</span>
            </button>
            <button
              type="button"
              onClick={() => setForm({ abierto: true, editar: m })}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label={`Editar ${etiqueta}`}
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setBorrando(m.id)}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700"
              aria-label={`Eliminar ${etiqueta}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
        {!declarado && m.declarado_at && (
          <p className="mt-2 text-xs text-amber-800">
            Se había declarado el {formatFecha(m.declarado_at.slice(0, 10))}, pero el movimiento oficial se eliminó en RolHer.
          </p>
        )}
      </>
    );
  }

  async function eliminar(m: MovimientoInterno) {
    const res = await eliminarMovimientoInterno(m.id);
    setBorrando(null);
    if (res.error !== null) return setAviso({ tono: 'error', texto: res.error });
    setData((prev) => (prev ?? []).filter((x) => x.id !== m.id));
    setAviso({ tono: 'ok', texto: `Eliminado: ${m.categoria} ${formatMoneda(m.monto)}.` });
  }

  async function exportar() {
    const { desde, hasta } = rangoMes(mes);
    await entregarArchivo(cajaACsv(movs), `gea-caja-interna-${desde}_a_${hasta}.csv`);
  }

  return (
    <div className="space-y-5">
      <PendientesBar pendientes={pendientes} onResolver={resolverPendiente} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1" role="group" aria-label="Mes">
          <button type="button" onClick={() => setMes((m) => moverMes(m, -1))} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50" aria-label="Mes anterior">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <p className="min-w-0 flex-1 text-center text-base font-semibold first-letter:uppercase text-slate-900 sm:w-48 sm:flex-none" aria-live="polite">
            {etiquetaMesLarga(mes)}
          </p>
          <button type="button" onClick={() => setMes((m) => moverMes(m, 1))} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50" aria-label="Mes siguiente">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
          {!esMesActual && (
            <button type="button" onClick={() => setMes(claveMes(hoy))} className="ml-1 h-11 rounded-xl px-3 text-sm font-medium text-teal-700 hover:bg-teal-50">
              Hoy
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button type="button" onClick={() => setImportar(true)} className="btn-secondary px-3 text-sm sm:px-4 sm:text-base">
            <FileUp className="h-5 w-5 shrink-0" aria-hidden /> Importar Excel / CSV
          </button>
          <button type="button" onClick={() => void exportar()} disabled={!movs.length} className="btn-secondary px-3 text-sm sm:px-4 sm:text-base">
            <Download className="h-5 w-5 shrink-0" aria-hidden /> Exportar CSV
          </button>
          <button type="button" onClick={() => setForm({ abierto: true, editar: null })} className="btn-primary col-span-2 px-4 text-sm sm:text-base">
            <Plus className="h-5 w-5" aria-hidden /> Cargar
          </button>
        </div>
      </div>

      <SaldoHero s={canales} mes={mes} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {esMesActual && (
          <Vidrio className="p-4">
            <p className="mb-2 text-sm font-semibold text-slate-700">Hoy · {formatFecha(hoy)}</p>
            <Totales t={totHoy} />
          </Vidrio>
        )}
        <Vidrio className={`p-4 ${esMesActual ? '' : 'lg:col-span-2'}`}>
          <p className="mb-2 text-sm font-semibold first-letter:uppercase text-slate-700">
            {etiquetaMesLarga(mes)} · {totMes.cantidad} {totMes.cantidad === 1 ? 'movimiento' : 'movimientos'}
          </p>
          <Totales t={totMes} />
        </Vidrio>
        <Vidrio className="p-4">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-slate-700">Puente con RolHer</p>
            <p className="text-xs tabular-nums text-slate-500">
              {puente.dias ? `${puente.dias} ${puente.dias === 1 ? 'día' : 'días'} por declarar` : movs.length ? 'Todo declarado ✓' : ''}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-xs font-medium tabular-nums text-slate-500">
                <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden /> Declarado ({totMes.declarados})
              </dt>
              <dd className="truncate font-semibold tabular-nums text-slate-900">{formatMoneda(totMes.montoDeclarado)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-xs font-medium tabular-nums text-slate-500">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden /> Ingresos ({puente.nIngresos})
              </dt>
              <dd className="truncate font-semibold tabular-nums text-emerald-700">{formatMoneda(puente.ingresos)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-xs font-medium tabular-nums text-slate-500">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden /> Egresos ({puente.nEgresos})
              </dt>
              <dd className="truncate font-semibold tabular-nums text-orange-700">{formatMoneda(puente.egresos)}</dd>
            </div>
          </dl>
          <p className="mt-1.5 text-xs text-slate-500">Ingresos y egresos todavía privados (sin declarar).</p>
        </Vidrio>
      </div>

      <ArqueoCaja efectivo={canales.efectivo} mes={mes} />

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className={`grid grid-cols-3 gap-1 p-1 lg:flex-1 ${GEA_VIDRIO}`} role="radiogroup" aria-label="Ver movimientos">
        {VISTAS.map(({ v, label }) => {
          const on = vista === v;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setVista(v)}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition sm:text-base ${
                on
                  ? v === 'INGRESO'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : v === 'EGRESO'
                      ? 'bg-orange-700 text-white shadow-sm'
                      : 'bg-gea-grafito text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              {label}
              <span className={`text-xs font-medium tabular-nums ${on ? 'text-white/80' : 'text-slate-400'}`}>{cuentaTipo[v]}</span>
            </button>
          );
        })}
      </div>
        <div role="search" className="relative lg:w-80">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setBusqueda('')}
            placeholder="Buscar movimientos o novedades"
            aria-label="Buscar en la caja interna"
            enterKeyHint="search"
            autoComplete="off"
            className="h-11 w-full rounded-full border border-gea-borde bg-white/80 pl-10 pr-11 text-base text-slate-900 shadow-sm backdrop-blur placeholder:text-sm placeholder:text-stone-400 focus:border-gea-grafito focus:outline-none focus:ring-2 focus:ring-gea-grafito/10 [&::-webkit-search-cancel-button]:hidden"
          />
          {buscando && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              className="absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-full text-stone-500 hover:text-gea-grafito"
              aria-label="Borrar búsqueda"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
      {buscando && (
        <p className="-mt-2 flex flex-wrap items-center gap-2" role="status">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-gea-grafito px-3 text-xs font-semibold tabular-nums text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-gea-rosa" aria-hidden />
            {visibles.length} {visibles.length === 1 ? 'resultado' : 'resultados'} · {subtotal.monto < 0 ? '−' : ''}
            {formatMoneda(Math.abs(subtotal.monto))}
          </span>
          <span className="truncate text-xs text-stone-500">para “{busqueda.trim()}”</span>
        </p>
      )}

      {/* En "Todos" sin filtros el saldo ya está en la tarjeta Saldo total: la barra solo aparece si la vista está filtrada. */}
      {(buscando || vista !== 'TODOS' || filtro !== 'TODOS') && (
        <div
          className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-3 ${
            vista === 'INGRESO' ? 'border-emerald-200 bg-emerald-50/90' : vista === 'EGRESO' ? 'border-orange-200 bg-orange-50/90' : 'border-white/70 bg-white/75 shadow-sm backdrop-blur-md'
          }`}
          aria-live="polite"
        >
          <p className="text-sm font-medium text-slate-700">
            {vista === 'INGRESO' ? 'Subtotal ingresos' : vista === 'EGRESO' ? 'Subtotal egresos' : 'Saldo de la vista'}
            <span className="font-normal text-slate-500">
              {' '}
              · {subtotal.cantidad} {subtotal.cantidad === 1 ? 'movimiento' : 'movimientos'}
              {filtro !== 'TODOS' ? ` ${filtro === 'PRIVADO' ? 'privados' : 'declarados'}` : ''}
            </span>
          </p>
          <p
            className={`text-lg font-semibold tabular-nums ${
              vista === 'INGRESO' ? 'text-emerald-700' : vista === 'EGRESO' ? 'text-orange-700' : montoClase(subtotal.monto)
            }`}
          >
            {vista === 'INGRESO' ? '+' : vista === 'EGRESO' ? '−' : ''}
            {formatMoneda(subtotal.monto)}
          </p>
        </div>
      )}

      <div className="flex items-center gap-2">
      <div className="-ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 pl-4 sm:ml-0 sm:pl-0" role="radiogroup" aria-label="Estado">
        {FILTROS.map(({ v, label }) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={filtro === v}
            onClick={() => setFiltro(v)}
            className={`chip ${filtro === v ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
        {dias.length > 1 && (
          <button
            type="button"
            onClick={() => setAbiertos(Object.fromEntries(dias.map((d) => [d.fecha, !todosAbiertos])))}
            className="mb-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 sm:flex sm:w-auto sm:gap-1.5 sm:px-3 sm:text-sm sm:font-medium"
            aria-label={todosAbiertos ? 'Contraer todos los días' : 'Expandir todos los días'}
          >
            {todosAbiertos ? <ChevronsDownUp className="h-5 w-5" aria-hidden /> : <ChevronsUpDown className="h-5 w-5" aria-hidden />}
            <span className="hidden sm:inline">{todosAbiertos ? 'Contraer días' : 'Expandir días'}</span>
          </button>
        )}
      </div>

      {cargando && !data ? (
        <LoadingState texto="Cargando caja interna…" forma="gea" />
      ) : error ? (
        <ErrorState mensaje={error} onRetry={() => void recargar()} />
      ) : dias.length === 0 ? (
        buscando ? (
          <EstadoVacio icono={SearchX} titulo={`Sin resultados para “${busqueda.trim()}”`} texto="Probá con otra palabra: busca en categorías, detalles, recepcionistas y novedades.">
            <button type="button" onClick={() => setBusqueda('')} className="btn-primary h-11 px-4 text-sm">
              <X className="h-4 w-4" aria-hidden /> Limpiar búsqueda
            </button>
            {(vista !== 'TODOS' || filtro !== 'TODOS') && (
              <button type="button" onClick={() => { setBusqueda(''); setVista('TODOS'); setFiltro('TODOS'); }} className="btn-secondary h-11 px-4 text-sm">
                Quitar todos los filtros
              </button>
            )}
          </EstadoVacio>
        ) : movs.length > 0 && (vista !== 'TODOS' || filtro !== 'TODOS') ? (
          <EstadoVacio
            icono={FilterX}
            titulo={`Sin ${vista === 'INGRESO' ? 'ingresos' : vista === 'EGRESO' ? 'egresos' : 'movimientos'}${filtro === 'TODOS' ? '' : filtro === 'PRIVADO' ? ' privados' : ' declarados'} este mes`}
            texto="Hay movimientos cargados, pero ninguno con este filtro."
          >
            <button type="button" onClick={() => { setVista('TODOS'); setFiltro('TODOS'); }} className="btn-primary h-11 px-4 text-sm">
              <FilterX className="h-4 w-4" aria-hidden /> Ver todos
            </button>
          </EstadoVacio>
        ) : (
          <EstadoVacio
            icono={Inbox}
            titulo={`Sin movimientos en ${etiquetaMesLarga(mes)}`}
            texto="Cargá los cierres y gastos del día, o subí la planilla del mes: todo queda privado hasta que lo declares en RolHer."
          >
            <button type="button" onClick={() => setForm({ abierto: true, editar: null })} className="btn-primary h-11 px-4 text-sm">
              <Plus className="h-4 w-4" aria-hidden /> Cargar
            </button>
            <button type="button" onClick={() => setImportar(true)} className="btn-secondary h-11 px-4 text-sm">
              <FileUp className="h-4 w-4" aria-hidden /> Importar planilla
            </button>
          </EstadoVacio>
        )
      ) : (
        <div className="space-y-5">
          {dias.map(({ fecha, movs: lista, totales }) => (
            <section key={fecha} aria-label={etiquetaDiaLarga(fecha)} className="rounded-2xl">
              {(() => {
                const abierto = estaAbierto(fecha);
                const privados = lista.filter((x) => x.estado === 'PRIVADO').length;
                const balance = vista === 'INGRESO' ? totales.ingresos : vista === 'EGRESO' ? -totales.egresos : totales.saldo;
                return (
                  <header
                    className={`sticky top-16 z-10 flex items-center gap-2 border-white/70 bg-white/80 p-1.5 pl-1 sm:top-[4.5rem] ${GEA_VIDRIO_BASE} ${abierto ? 'mb-2' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => setAbiertos((x) => ({ ...x, [fecha]: !abierto }))}
                      aria-expanded={abierto}
                      aria-controls={`dia-${fecha}`}
                      className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-white/70"
                    >
                      <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition ${abierto ? '' : '-rotate-90'}`} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 break-words text-sm font-semibold first-letter:uppercase text-slate-900">{etiquetaDiaLarga(fecha)}</span>
                          {fecha === hoy && <span className="shrink-0 rounded-full bg-gea-grafito px-2 py-0.5 text-[11px] font-semibold text-white">Hoy</span>}
                          {diasSinCierres.has(fecha) && (
                            <span className="shrink-0 rounded-full bg-stone-100/90 px-2 py-0.5 text-[11px] font-medium text-stone-600 ring-1 ring-inset ring-stone-200">
                              Sin cierres
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs tabular-nums text-slate-500">
                          {vista !== 'EGRESO' && <span className="text-emerald-700">+{formatMoneda(totales.ingresos)}</span>}
                          {vista !== 'INGRESO' && <span className="text-orange-700">−{formatMoneda(totales.egresos)}</span>}
                          {vista === 'TODOS' && (
                            <span>
                              Balance <b className={`font-semibold ${montoClase(balance)}`}>{formatMoneda(balance)}</b>
                            </span>
                          )}
                          <span className="text-slate-400">
                            · {lista.length} mov.{privados ? ` · ${privados} privado${privados === 1 ? '' : 's'}` : ' · todo declarado'}
                          </span>
                        </span>
                      </span>
                    </button>
                    {privados > 0 ? (
                      <button
                        type="button"
                        onClick={() => setDeclararDia(fecha)}
                        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 text-sm font-semibold text-teal-800 transition hover:bg-teal-100"
                        aria-label={`Declarar día completo: ${privados} privados del ${etiquetaDiaLarga(fecha)}`}
                      >
                        <CheckCheck className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="hidden min-[400px]:inline">Declarar día</span>
                        <span className="min-[400px]:hidden">Declarar</span>
                      </button>
                    ) : (
                      <span className="mr-2 hidden shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 sm:inline-flex">
                        <BadgeCheck className="h-4 w-4" aria-hidden /> Declarado
                      </span>
                    )}
                  </header>
                );
              })()}
              <Desplegable abierto={estaAbierto(fecha)} id={`dia-${fecha}`}>
              {totales.ingresos > 0 && vista !== 'EGRESO' && (
                <p className="mb-2 px-2 text-xs tabular-nums text-slate-500">
                  Ingresos del día:{' '}
                  {MEDIOS_PAGO.map((medio) => [medio, lista.filter((x) => x.tipo === 'INGRESO' && x.medio_pago === medio).reduce((a, x) => a + x.monto, 0)] as const)
                    .filter(([, v]) => v > 0)
                    .map(([medio, v]) => `${MEDIO_PAGO_LABEL[medio].toLowerCase()} ${formatMoneda(v)}`)
                    .join(' · ')}
                </p>
              )}
              <ul className="space-y-2 pb-1">
                {bloquesDelDia(lista).map((b) =>
                  b.tipo === 'cierre' ? (
                    <li key={b.clave} className={`overflow-hidden bg-white/80 ${GEA_VIDRIO_BASE}`}>
                      <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="break-words font-semibold text-slate-900">
                            {[TURNO_RECEPCION_LABEL[b.turno], b.recepcionista, b.cantidadTurnos ? `${b.cantidadTurnos} turnos` : null].filter(Boolean).join(' · ')}
                          </p>
                          <p className="text-xs text-slate-500">Cierre de recepción</p>
                        </div>
                        <div className="flex shrink-0 items-start gap-1">
                          {!novPorClave.get(b.clave) && (
                            <button
                              type="button"
                              onClick={() => setNotaDe({ fecha: b.filas[0]!.fecha, turno: b.turno, recepcionista: b.recepcionista })}
                              className="-my-1 grid h-11 w-11 place-items-center rounded-xl text-stone-400 transition hover:bg-white hover:text-gea-grafito"
                              aria-label={`Agregar novedad al turno ${TURNO_RECEPCION_LABEL[b.turno].toLowerCase()}`}
                              title="Agregar novedad"
                            >
                              <NotebookPen className="h-4 w-4" aria-hidden />
                            </button>
                          )}
                          <p className="text-right tabular-nums">
                            <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">Total</span>
                            <span className="font-semibold text-emerald-700">+{formatMoneda(b.total)}</span>
                          </p>
                        </div>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {b.filas.map((m) => (
                          <li
                            key={m.id}
                            className={`border-l-4 px-3.5 py-3 ${m.estado === 'DECLARADO' ? 'border-l-emerald-500 bg-emerald-50/40' : 'border-l-gea-borde'} ${destellos.has(m.id) ? 'animate-[gea-destello_1.6s_ease-out]' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="flex items-center gap-1.5 font-medium text-slate-800">
                                  {m.medio_pago === 'EFECTIVO' ? (
                                    <Banknote className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                                  ) : (
                                    <Smartphone className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                                  )}
                                  <span className="truncate">{MEDIO_PAGO_LABEL[m.medio_pago]}</span>
                                </p>
                                {m.descripcion && <p className="truncate text-sm text-slate-500">{m.descripcion}</p>}
                              </div>
                              <p className="shrink-0 font-semibold tabular-nums text-emerald-700">+{formatMoneda(m.monto)}</p>
                            </div>
                            {acciones(m, `${MEDIO_PAGO_LABEL[m.medio_pago].toLowerCase()} turno ${TURNO_RECEPCION_LABEL[b.turno].toLowerCase()}`)}
                          </li>
                        ))}
                      </ul>
                      {(() => {
                        const nota = novPorClave.get(b.clave);
                        if (!nota) return null;
                        const activa = novedadActiva(nota);
                        return (
                          <button
                            type="button"
                            onClick={() => setNotaDe({ fecha: nota.fecha, turno: nota.turno_recepcion, recepcionista: b.recepcionista })}
                            className="flex min-h-[44px] w-full items-start gap-2 border-t border-slate-100 bg-gea-lino/40 px-3.5 py-2.5 text-left transition hover:bg-gea-lino"
                            aria-label={`Novedad del turno: ${nota.texto}${activa ? ' (pendiente)' : ''}. Tocá para editar.`}
                          >
                            <NotebookPen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden />
                            <span className={`min-w-0 flex-1 break-words text-xs leading-relaxed ${nota.resuelta_at ? 'text-stone-400 line-through' : 'text-stone-500'}`}>
                              {nota.texto}
                            </span>
                            {activa ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gea-rosa/10 px-2 py-0.5 text-[11px] font-semibold text-gea-rosa-texto ring-1 ring-inset ring-gea-rosa/30">
                                <span className="h-1.5 w-1.5 rounded-full bg-gea-rosa" aria-hidden /> Pendiente
                              </span>
                            ) : nota.resuelta_at ? (
                              <span className="shrink-0 text-[11px] font-medium text-stone-400">Resuelta ✓</span>
                            ) : null}
                          </button>
                        );
                      })()}
                    </li>
                  ) : (
                    <li
                      key={b.clave}
                      className={`border-l-4 p-3.5 ${GEA_VIDRIO_BASE} ${b.mov.estado === 'DECLARADO' ? 'border-l-emerald-500 bg-emerald-50/70' : 'border-l-gea-borde bg-white/80'} ${destellos.has(b.mov.id) ? 'animate-[gea-destello_1.6s_ease-out]' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{b.mov.categoria}</p>
                          <p className="truncate text-sm text-slate-500">
                            {[b.mov.recepcionista, b.mov.cantidad_turnos ? `${b.mov.cantidad_turnos} turnos` : null, b.mov.descripcion, MEDIO_PAGO_LABEL[b.mov.medio_pago]]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <p className={`shrink-0 font-semibold tabular-nums ${b.mov.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-orange-700'}`}>
                          {signo(b.mov) > 0 ? '+' : '−'}
                          {formatMoneda(b.mov.monto)}
                        </p>
                      </div>
                      {acciones(b.mov, `${b.mov.categoria} ${formatMoneda(b.mov.monto)}`)}
                    </li>
                  ),
                )}
              </ul>
              </Desplegable>
            </section>
          ))}
        </div>
      )}

      {movs.length > 0 && <ResumenMensual r={resumen} mes={mes} diario={diario} />}

      <MovimientoInternoSheet
        abierto={form.abierto}
        editar={form.editar}
        fechaInicial={esMesActual ? hoy : `${mes}-01`}
        existentes={movs}
        novedades={novedades}
        avisoNovedades={avisoNovedades}
        onNovedad={aplicarNovedad}
        onClose={() => setForm({ abierto: false, editar: null })}
        onGuardado={reemplazar}
      />
      <NovedadSheet
        cierre={notaDe}
        novedad={notaDe ? (novPorClave.get(claveCierre(notaDe.fecha, notaDe.turno, notaDe.recepcionista)) ?? null) : null}
        aviso={avisoNovedades}
        onClose={() => setNotaDe(null)}
        onGuardada={aplicarNovedad}
      />
      <ImportarSheet
        abierto={importar}
        onClose={() => setImportar(false)}
        onImportado={(cantidad, desde) => {
          setImportar(false);
          // Se muestra el mes importado (si ya era el actual, se vuelve a pedir).
          if (desde && claveMes(desde) !== mes) setMes(claveMes(desde));
          else void recargar();
          setAviso({ tono: 'ok', texto: `Importados ${cantidad} movimientos como Privado. Revisalos y declaralos cuando quieras.` });
        }}
      />
      <DeclararDiaSheet
        fecha={declararDia}
        movs={privadosDia}
        onClose={() => setDeclararDia(null)}
        onDeclarado={(hechos, fallidos) => {
          const porId = new Map(hechos.map((m) => [m.id, m]));
          if (hechos.length) setData((prev) => (prev ?? []).map((x) => porId.get(x.id) ?? x));
          destellar(hechos.map((m) => m.id));
          const total = hechos.reduce((a, m) => a + (m.monto_declarado ?? m.monto), 0);
          setAviso(
            fallidos
              ? { tono: 'error', texto: `Se declararon ${hechos.length}; ${fallidos} quedaron privados por un error. Revisalos en la ventana.` }
              : { tono: 'ok', texto: `Día declarado en RolHer (unidad HOTEL): ${hechos.length} movimientos · ${formatMoneda(total)}.` },
          );
        }}
      />
      <GeaToast aviso={aviso} onCerrar={() => setAviso(null)} />
      {/* Atajo flotante para cargar desde cualquier punto de la lista (solo celular). */}
      <button
        type="button"
        onClick={() => setForm({ abierto: true, editar: null })}
        className="fixed right-4 z-20 grid h-14 w-14 place-items-center rounded-full bg-gea-grafito text-white shadow-lg ring-4 ring-white/70 transition active:scale-95 sm:hidden"
        style={{ bottom: 'calc(5.75rem + env(safe-area-inset-bottom))' }}
        aria-label="Cargar en la caja interna"
      >
        <Plus className="h-6 w-6" aria-hidden />
      </button>
      <DeclararSheet
        mov={declarar}
        onClose={() => setDeclarar(null)}
        onDeclarado={(m) => {
          setData((prev) => (prev ?? []).map((x) => (x.id === m.id ? m : x)));
          destellar([m.id]);
          setAviso({ tono: 'ok', texto: `Declarado en RolHer (unidad HOTEL): ${formatMoneda(m.monto_declarado ?? m.monto)}.` });
        }}
      />
    </div>
  );
}
