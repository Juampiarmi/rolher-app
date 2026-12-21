'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Banknote, ChevronLeft, ChevronRight, Download, FileUp, Lock, Pencil, Plus, Send, Smartphone, Trash2 } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { MovimientoInternoSheet } from '@/components/hotel/MovimientoInternoSheet';
import { DeclararSheet } from '@/components/hotel/DeclararSheet';
import { ImportarSheet } from '@/components/hotel/ImportarSheet';
import { eliminarMovimientoInterno, fetchMovimientosInternos } from '@/lib/hotelData';
import {
  bloquesDelDia,
  cajaACsv,
  MEDIOS_DIGITALES,
  porDia,
  resumenMes,
  saldoPorCanal,
  subtotalVista,
  totalesCaja,
  TURNO_RECEPCION_LABEL,
  type MovimientoInterno,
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

function Canal({ titulo, ayuda, icono: Icono, c, detalle }: { titulo: string; ayuda: string; icono: typeof Banknote; c: SaldoCanal; detalle?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-3.5">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
        <Icono className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /> {titulo}
      </p>
      <p className={`mt-1 truncate text-2xl font-semibold tabular-nums ${montoClase(c.saldo)}`}>{formatMoneda(c.saldo)}</p>
      <p className="mt-1 text-xs tabular-nums text-slate-500">
        <span className="text-emerald-700">+{formatMoneda(c.ingresos)}</span> ingresos − <span className="text-orange-700">{formatMoneda(c.egresos)}</span> egresos
      </p>
      <p className="mt-0.5 text-xs text-slate-500">{detalle ?? ayuda}</p>
    </div>
  );
}

/** Saldo discriminado: plata física (cajón) contra plataforma / MP, transferencia y tarjeta. */
function SaldoCanales({ s, mes }: { s: SaldoPorCanal; mes: string }) {
  const digitales = MEDIOS_DIGITALES.filter((m) => s.porMedio[m].ingresos || s.porMedio[m].egresos);
  return (
    <Card className="p-4">
      <h3 className="text-base font-semibold text-slate-900">
        Saldo por canal <span className="font-normal text-slate-500 first-letter:uppercase">· {etiquetaMesLarga(mes)}</span>
      </h3>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Canal titulo="Efectivo (cajón)" icono={Banknote} c={s.efectivo} ayuda="Ingresos en efectivo − egresos en efectivo." />
        <Canal
          titulo="Plataforma / Mercado Pago"
          icono={Smartphone}
          c={s.digital}
          ayuda="Incluye Mercado Pago, transferencia y tarjeta."
          detalle={
            digitales.length
              ? digitales.map((m) => `${MEDIO_PAGO_LABEL[m]} ${formatMoneda(s.porMedio[m].saldo)}`).join(' · ')
              : 'Incluye Mercado Pago, transferencia y tarjeta.'
          }
        />
        <div className="min-w-0 rounded-xl border border-slate-900 bg-slate-900 p-3.5 text-white">
          <p className="text-sm font-semibold text-slate-200">Saldo total</p>
          <p className={`mt-1 truncate text-2xl font-semibold tabular-nums ${s.total < 0 ? 'text-rose-300' : 'text-white'}`}>{formatMoneda(s.total)}</p>
          <p className="mt-1 text-xs tabular-nums text-slate-300">
            Efectivo {formatMoneda(s.efectivo.saldo)} + plataforma {formatMoneda(s.digital.saldo)}
          </p>
        </div>
      </div>
    </Card>
  );
}

const pct = (n: number, total: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '—');
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Resumen mensual (equivale a la hoja "Resumen mensual" de la planilla, con promedios por día real). */
function ResumenMensual({ r, mes, egresos }: { r: ResumenMes; mes: string; egresos: number }) {
  const medios = MEDIOS_PAGO.filter((m) => r.ingresosPorMedio[m] > 0);
  return (
    <Card className="p-4">
      <h3 className="text-base font-semibold first-letter:uppercase text-slate-900">Resumen de {etiquetaMesLarga(mes)}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {medios.map((m) => (
          <div key={m} className="min-w-0">
            <dt className="text-xs font-medium text-slate-500">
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
          <dt className="text-xs font-medium text-slate-500">Promedio diario ({r.dias} días)</dt>
          <dd className="truncate font-semibold tabular-nums text-slate-900">{formatMoneda(r.promedioDiario)}</dd>
        </div>
        {r.mejorDia && (
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-500">Mejor día · {fechaCorta(r.mejorDia.fecha)}</dt>
            <dd className="truncate font-semibold tabular-nums text-emerald-700">{formatMoneda(r.mejorDia.monto)}</dd>
          </div>
        )}
        {r.peorDia && (
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-500">Día más flojo · {fechaCorta(r.peorDia.fecha)}</dt>
            <dd className="truncate font-semibold tabular-nums text-slate-700">{formatMoneda(r.peorDia.monto)}</dd>
          </div>
        )}
      </dl>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0">
          <h4 className="mb-1.5 text-sm font-semibold text-slate-700">Ingresos por recepcionista</h4>
          {r.porRecepcionista.length ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="py-1 font-medium">Recepcionista</th>
                  <th className="py-1 text-right font-medium">Turnos</th>
                  <th className="py-1 text-right font-medium">Ingresos</th>
                  <th className="py-1 text-right font-medium">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {r.porRecepcionista.map((x) => (
                  <tr key={x.nombre}>
                    <td className="max-w-0 truncate py-1.5 pr-2 text-slate-800">{x.nombre}</td>
                    <td className="py-1.5 text-right tabular-nums text-slate-600">{x.turnos || '—'}</td>
                    <td className="py-1.5 text-right font-medium tabular-nums text-slate-900">{formatMoneda(x.ingresos)}</td>
                    <td className="py-1.5 pl-2 text-right tabular-nums text-slate-500">{pct(x.ingresos, r.ingresos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500">Cargá los cierres con recepcionista para ver el ranking.</p>
          )}
        </div>
        <div className="min-w-0">
          <h4 className="mb-1.5 text-sm font-semibold text-slate-700">Egresos por categoría</h4>
          {r.egresosPorCategoria.length ? (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {r.egresosPorCategoria.map((c) => (
                  <tr key={c.categoria}>
                    <td className="break-words py-1.5 pr-2 text-slate-800">
                      {c.categoria}
                      {c.retiro && <span className="block text-xs text-slate-500">Personal, no es gasto del hotel</span>}
                    </td>
                    <td className="py-1.5 text-right font-medium tabular-nums text-slate-900">{formatMoneda(c.monto)}</td>
                    <td className="w-12 py-1.5 pl-2 text-right tabular-nums text-slate-500">{pct(c.monto, egresos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500">Sin egresos en el mes.</p>
          )}
        </div>
      </div>
    </Card>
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

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const movs = useMemo(() => data ?? [], [data]);
  const totMes = useMemo(() => totalesCaja(movs), [movs]);
  const totHoy = useMemo(() => totalesCaja(movs.filter((m) => m.fecha === hoy)), [movs, hoy]);
  const porEstado = useMemo(() => (filtro === 'TODOS' ? movs : movs.filter((m) => m.estado === filtro)), [movs, filtro]);
  const visibles = useMemo(() => (vista === 'TODOS' ? porEstado : porEstado.filter((m) => m.tipo === vista)), [porEstado, vista]);
  const subtotal = useMemo(() => subtotalVista(porEstado, vista), [porEstado, vista]);
  const cuentaTipo = useMemo(
    () => ({ TODOS: porEstado.length, INGRESO: porEstado.filter((m) => m.tipo === 'INGRESO').length, EGRESO: porEstado.filter((m) => m.tipo === 'EGRESO').length }),
    [porEstado],
  );
  const canales = useMemo(() => saldoPorCanal(movs), [movs]);
  const dias = useMemo(() => porDia(visibles), [visibles]);
  const resumen = useMemo(() => resumenMes(movs), [movs]);
  const esMesActual = mes === claveMes(hoy);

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

      {aviso && (
        <p
          role={aviso.tono === 'ok' ? 'status' : 'alert'}
          className={`rounded-xl border px-4 py-3 text-sm ${
            aviso.tono === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {aviso.texto}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {esMesActual && (
          <Card className="p-4">
            <p className="mb-2 text-sm font-semibold text-slate-700">Hoy · {formatFecha(hoy)}</p>
            <Totales t={totHoy} />
          </Card>
        )}
        <Card className={`p-4 ${esMesActual ? '' : 'lg:col-span-2'}`}>
          <p className="mb-2 text-sm font-semibold first-letter:uppercase text-slate-700">
            {etiquetaMesLarga(mes)} · {totMes.cantidad} {totMes.cantidad === 1 ? 'movimiento' : 'movimientos'}
          </p>
          <Totales t={totMes} />
        </Card>
        <Card className="p-4">
          <p className="mb-2 text-sm font-semibold text-slate-700">Puente con RolHer</p>
          <dl className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-xs font-medium text-slate-500">
                <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> Declarado ({totMes.declarados})
              </dt>
              <dd className="truncate font-semibold tabular-nums text-slate-900">{formatMoneda(totMes.montoDeclarado)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-xs font-medium text-slate-500">
                <Lock className="h-3.5 w-3.5" aria-hidden /> Privado ({totMes.privados})
              </dt>
              <dd className="truncate font-semibold tabular-nums text-slate-900">{formatMoneda(totMes.montoPrivado)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      {movs.length > 0 && <SaldoCanales s={canales} mes={mes} />}

      <div className="glass grid grid-cols-3 gap-1 rounded-2xl border p-1" role="radiogroup" aria-label="Ver movimientos">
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
                      : 'bg-[#2D2C2A] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              {label}
              <span className={`text-xs font-medium tabular-nums ${on ? 'text-white/80' : 'text-slate-400'}`}>{cuentaTipo[v]}</span>
            </button>
          );
        })}
      </div>

      <div
        className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-3 ${
          vista === 'INGRESO' ? 'border-emerald-200 bg-emerald-50' : vista === 'EGRESO' ? 'border-orange-200 bg-orange-50' : 'border-slate-200/80 bg-white'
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

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="Estado">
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

      {cargando && !data ? (
        <LoadingState texto="Cargando caja interna…" />
      ) : error ? (
        <ErrorState mensaje={error} onRetry={() => void recargar()} />
      ) : dias.length === 0 ? (
        <Card>
          <EmptyState
            titulo={`Sin ${vista === 'INGRESO' ? 'ingresos' : vista === 'EGRESO' ? 'egresos' : 'movimientos'}${filtro === 'TODOS' ? '' : filtro === 'PRIVADO' ? ' privados' : ' declarados'} este mes`}
            texto="Cargá ingresos y egresos del día: quedan privados hasta que los declares en RolHer."
            action={
              <button type="button" onClick={() => setForm({ abierto: true, editar: null })} className="btn-primary">
                <Plus className="h-5 w-5" aria-hidden /> Nuevo movimiento
              </button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {dias.map(({ fecha, movs: lista, totales }) => (
            <section key={fecha} aria-label={etiquetaDiaLarga(fecha)}>
              <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-1">
                <h3 className="text-sm font-semibold first-letter:uppercase text-slate-800">{etiquetaDiaLarga(fecha)}</h3>
                <p className="text-xs tabular-nums text-slate-500">
                  {vista === 'INGRESO' ? (
                    <span className="font-semibold text-emerald-700">+{formatMoneda(totales.ingresos)}</span>
                  ) : vista === 'EGRESO' ? (
                    <span className="font-semibold text-orange-700">−{formatMoneda(totales.egresos)}</span>
                  ) : (
                    <>
                      <span className="text-emerald-700">+{formatMoneda(totales.ingresos)}</span> ·{' '}
                      <span className="text-orange-700">−{formatMoneda(totales.egresos)}</span> · Saldo{' '}
                      <b className={`font-semibold ${totales.saldo < 0 ? 'text-rose-600' : 'text-slate-800'}`}>{formatMoneda(totales.saldo)}</b>
                    </>
                  )}
                </p>
                {totales.ingresos > 0 && vista !== 'EGRESO' && (
                  <p className="w-full text-xs tabular-nums text-slate-500">
                    Ingresos del día:{' '}
                    {MEDIOS_PAGO.map((medio) => [medio, lista.filter((x) => x.tipo === 'INGRESO' && x.medio_pago === medio).reduce((a, x) => a + x.monto, 0)] as const)
                      .filter(([, v]) => v > 0)
                      .map(([medio, v]) => `${MEDIO_PAGO_LABEL[medio].toLowerCase()} ${formatMoneda(v)}`)
                      .join(' · ')}
                  </p>
                )}
              </header>
              <ul className="space-y-2">
                {bloquesDelDia(lista).map((b) =>
                  b.tipo === 'cierre' ? (
                    <li key={b.clave} className="card overflow-hidden p-0">
                      <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {[TURNO_RECEPCION_LABEL[b.turno], b.recepcionista, b.cantidadTurnos ? `${b.cantidadTurnos} turnos` : null].filter(Boolean).join(' · ')}
                          </p>
                          <p className="text-xs text-slate-500">Cierre de recepción</p>
                        </div>
                        <p className="shrink-0 text-right tabular-nums">
                          <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">Total</span>
                          <span className="font-semibold text-emerald-700">+{formatMoneda(b.total)}</span>
                        </p>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {b.filas.map((m) => (
                          <li key={m.id} className="px-3.5 py-3">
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
                    </li>
                  ) : (
                    <li key={b.clave} className="card p-3.5">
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
            </section>
          ))}
        </div>
      )}

      {movs.length > 0 && <ResumenMensual r={resumen} mes={mes} egresos={totMes.egresos} />}

      <MovimientoInternoSheet
        abierto={form.abierto}
        editar={form.editar}
        fechaInicial={esMesActual ? hoy : `${mes}-01`}
        existentes={movs}
        onClose={() => setForm({ abierto: false, editar: null })}
        onGuardado={reemplazar}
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
      <DeclararSheet
        mov={declarar}
        onClose={() => setDeclarar(null)}
        onDeclarado={(m) => {
          setData((prev) => (prev ?? []).map((x) => (x.id === m.id ? m : x)));
          setAviso({ tono: 'ok', texto: `Declarado en RolHer (unidad HOTEL): ${formatMoneda(m.monto_declarado ?? m.monto)}.` });
        }}
      />
    </div>
  );
}
