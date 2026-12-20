'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, CopyPlus, MessageCircle, Users, Wand } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { MucamasSheet } from '@/components/hotel/MucamasSheet';
import { WhatsappSheet } from '@/components/hotel/WhatsappSheet';
import { CeldaTurnoSheet, type AccionesCelda, type CeldaElegida } from '@/components/hotel/CeldaTurnoSheet';
import { RefuerzoDiaSheet, type AccionesRefuerzo } from '@/components/hotel/RefuerzoDiaSheet';
import { GenerarSemanaSheet } from '@/components/hotel/GenerarSemanaSheet';
import {
  fetchMucamas,
  fetchRefuerzos,
  fetchTurnos,
  guardarRefuerzo,
  guardarSemana,
  guardarTurno,
  guardarTurnos,
  marcarAusencia,
  quitarAusencia,
  reemplazarTurno,
} from '@/lib/hotelData';
import {
  asignado,
  CLASE_AUSENTE,
  claveTurno,
  coberturaDia,
  completarVacios,
  ddmm,
  DIAS_CORTOS,
  DIAS_INICIAL,
  DIAS_LARGOS,
  diasDeSemana,
  ESTADO_LABEL,
  etiquetaSemana,
  lunesDe,
  mapaTurnos,
  mucamasDeSemana,
  PLANTEL_LABEL,
  porPlantel,
  resumenCobertura,
  TURNO_CLASES,
  TURNO_CORTO,
  TURNO_HORARIO,
  TURNO_INICIAL,
  TURNO_LABEL,
  turnoBase,
  type DiaRefuerzo,
  type Mucama,
  type TurnoAsignado,
} from '@/lib/hotelTurnos';
import { hoyISO, sumarDias } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';

const ANILLO_REFUERZO = 'ring-2 ring-inset ring-teal-500/70';

/** Cómo se ve un casillero: color, texto principal, texto chico y lectura para lectores de pantalla. */
function vistaCelda(t: TurnoAsignado | undefined, nombre: (id: string | null) => string) {
  if (!t) return { clase: TURNO_CLASES.LIBRE, principal: '+', chico: '', aria: 'Libre', inicial: TURNO_INICIAL.LIBRE };
  if (t.turno === 'FRANCO') return { clase: TURNO_CLASES.FRANCO, principal: 'Franco', chico: '', aria: 'Franco', inicial: 'F' };
  if (t.estado !== 'ASIGNADO')
    return {
      clase: CLASE_AUSENTE,
      principal: ESTADO_LABEL[t.estado],
      chico: TURNO_CORTO[t.turno],
      aria: `${ESTADO_LABEL[t.estado]} (turno ${TURNO_LABEL[t.turno].toLowerCase()})`,
      inicial: t.estado === 'AUSENTE' ? 'A' : 'S',
    };
  const chico = t.reemplaza_a ? `por ${nombre(t.reemplaza_a)}` : t.refuerzo ? 'Refuerzo' : TURNO_HORARIO[t.turno];
  return {
    clase: `${TURNO_CLASES[t.turno]} ${t.refuerzo ? ANILLO_REFUERZO : ''}`,
    principal: TURNO_CORTO[t.turno],
    chico,
    aria: `${TURNO_LABEL[t.turno]} ${TURNO_HORARIO[t.turno]}${t.refuerzo ? ', refuerzo' : ''}${t.reemplaza_a ? `, reemplaza a ${nombre(t.reemplaza_a)}` : ''}`,
    inicial: TURNO_INICIAL[t.turno],
  };
}

export function TurnosMucamas() {
  const hoy = hoyISO();
  const [lunes, setLunes] = useState(() => lunesDe(hoy));
  const dias = useMemo(() => diasDeSemana(lunes), [lunes]);
  const [diaMovil, setDiaMovil] = useState(() => Math.max(0, dias.indexOf(hoy)));
  const [turnos, setTurnos] = useState<TurnoAsignado[]>([]);
  const [refuerzos, setRefuerzos] = useState<DiaRefuerzo[]>([]);
  const [cargandoSemana, setCargandoSemana] = useState(true);
  const [errorSemana, setErrorSemana] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const [gestor, setGestor] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const [generar, setGenerar] = useState(false);
  const [celda, setCelda] = useState<CeldaElegida | null>(null);
  const [diaRef, setDiaRef] = useState<{ fecha: string; indiceDia: number } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const { data: listaMucamas, setData: setMucamas, error: errorMucamas, cargando: cargandoMucamas, recargar: recargarMucamas } = useAsync(fetchMucamas);
  const mucamas = useMemo(() => listaMucamas ?? [], [listaMucamas]);

  const pedido = useRef(0);
  const cargarSemana = useCallback(async () => {
    const id = ++pedido.current;
    setCargandoSemana(true);
    setErrorSemana(null);
    const [rt, rr] = await Promise.all([fetchTurnos(dias[0]!, dias[6]!), fetchRefuerzos(dias[0]!, dias[6]!)]);
    if (id !== pedido.current) return; // llegó tarde: ya se pidió otra semana
    setCargandoSemana(false);
    if (rt.error !== null) return setErrorSemana(rt.error);
    if (rr.error !== null) return setErrorSemana(rr.error);
    setTurnos(rt.data);
    setRefuerzos(rr.data);
  }, [dias]);

  useEffect(() => {
    void cargarSemana();
    setDiaMovil(Math.max(0, dias.indexOf(hoyISO())));
  }, [cargarSemana, dias]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const mapa = useMemo(() => mapaTurnos(turnos), [turnos]);
  const visibles = useMemo(() => mucamasDeSemana(mucamas, turnos, dias), [mucamas, turnos, dias]);
  const grupos = useMemo(() => porPlantel(visibles), [visibles]);
  const coberturas = useMemo(
    () => dias.map((f, i) => coberturaDia(f, i, visibles, mapa, refuerzos.find((r) => r.fecha === f))),
    [dias, visibles, mapa, refuerzos],
  );
  const nombre = useCallback((id: string | null) => mucamas.find((m) => m.id === id)?.nombre ?? 'otra mucama', [mucamas]);

  // ---- Cambios en la base: se aplican en pantalla y, si fallan, se recarga la semana.
  const poner = (fila: TurnoAsignado | { mucama_id: string; fecha: string; turno: 'LIBRE' }) =>
    setTurnos((prev) => {
      const resto = prev.filter((t) => !(t.mucama_id === fila.mucama_id && t.fecha === fila.fecha));
      return fila.turno === 'LIBRE' ? resto : [...resto, fila as TurnoAsignado];
    });

  const fallo = (err: string) => {
    void cargarSemana();
    return err;
  };

  const accionesCelda = (c: CeldaElegida): AccionesCelda => ({
    onTurno: async (turno, refuerzo) => {
      const previo = mapa.get(claveTurno(c.mucama.id, c.fecha));
      const fila =
        turno === 'LIBRE'
          ? { mucama_id: c.mucama.id, fecha: c.fecha, turno: 'LIBRE' as const }
          : asignado(c.mucama.id, c.fecha, turno, {
              refuerzo: turno !== 'FRANCO' && refuerzo,
              reemplaza_a: turno !== 'FRANCO' ? (previo?.reemplaza_a ?? null) : null,
            });
      poner(fila);
      const res = await guardarTurno(fila);
      return res.error !== null ? fallo(res.error) : null;
    },
    onAusencia: async (motivo) => {
      const res = await marcarAusencia(c.mucama.id, c.fecha, motivo);
      if (res.error !== null) return res.error;
      setTurnos((prev) => prev.map((t) => (t.mucama_id === c.mucama.id && t.fecha === c.fecha ? { ...t, estado: motivo } : t)));
      setAviso({ tono: 'ok', texto: `${c.mucama.nombre}: ${ESTADO_LABEL[motivo].toLowerCase()} el ${DIAS_LARGOS[c.indiceDia]!.toLowerCase()}. Podés elegir quién la reemplaza.` });
      return null;
    },
    onReemplazo: async (reemplazoId, motivo) => {
      const res = await reemplazarTurno(c.mucama.id, c.fecha, reemplazoId, motivo);
      if (res.error !== null) return res.error;
      await cargarSemana();
      setAviso({ tono: 'ok', texto: `${nombre(reemplazoId)} cubre el turno de ${c.mucama.nombre} el ${DIAS_LARGOS[c.indiceDia]!.toLowerCase()}.` });
      return null;
    },
    onQuitarAusencia: async () => {
      const res = await quitarAusencia(c.mucama.id, c.fecha);
      if (res.error !== null) return res.error;
      await cargarSemana();
      setAviso({ tono: 'ok', texto: `${c.mucama.nombre} vuelve a su turno del ${DIAS_LARGOS[c.indiceDia]!.toLowerCase()}.` });
      return null;
    },
  });

  const accionesRefuerzo = (fecha: string): AccionesRefuerzo => ({
    onConfig: async (dia) => {
      const res = await guardarRefuerzo(fecha, dia);
      if (res.error !== null) return res.error;
      setRefuerzos((prev) => [...prev.filter((r) => r.fecha !== fecha), ...(dia ? [{ fecha, ...dia }] : [])]);
      return null;
    },
    onAsignar: async (mucamaId, turno) => {
      const fila = asignado(mucamaId, fecha, turno, { refuerzo: true });
      poner(fila);
      const res = await guardarTurno(fila);
      return res.error !== null ? fallo(res.error) : null;
    },
    onQuitar: async (mucamaId) => {
      const fila = { mucama_id: mucamaId, fecha, turno: 'LIBRE' as const };
      poner(fila);
      const res = await guardarTurno(fila);
      return res.error !== null ? fallo(res.error) : null;
    },
  });

  async function completar(origen: 'HABITUAL' | 'ANTERIOR') {
    setOcupado(true);
    let nuevos: TurnoAsignado[];
    let refuerzosNuevos: DiaRefuerzo[] = [];
    const activas = visibles.filter((m) => m.activa);
    if (origen === 'HABITUAL') {
      nuevos = completarVacios(activas, dias, mapa, (m, i) => m.semana_habitual[i] ?? 'LIBRE');
    } else {
      const previos = diasDeSemana(sumarDias(lunes, -7));
      const [rt, rr] = await Promise.all([fetchTurnos(previos[0]!, previos[6]!), fetchRefuerzos(previos[0]!, previos[6]!)]);
      if (rt.error !== null || rr.error !== null) {
        setOcupado(false);
        return setAviso({ tono: 'error', texto: (rt.error ?? rr.error)! });
      }
      const mapaPrevio = mapaTurnos(rt.data);
      nuevos = completarVacios(activas, dias, mapa, (m, i) => turnoBase(mapaPrevio.get(claveTurno(m.id, previos[i]!))));
      refuerzosNuevos = rr.data
        .map((r) => ({ ...r, fecha: sumarDias(r.fecha, 7) }))
        .filter((r) => !refuerzos.some((x) => x.fecha === r.fecha));
    }
    if (!nuevos.length && !refuerzosNuevos.length) {
      setOcupado(false);
      return setAviso({
        tono: 'ok',
        texto:
          origen === 'HABITUAL'
            ? 'No hay nada para completar: los casilleros vacíos no tienen turno habitual cargado.'
            : 'No hay nada para copiar: la semana anterior no tiene turnos para los casilleros vacíos.',
      });
    }
    const res = await guardarTurnos(nuevos);
    for (const r of res.error === null ? refuerzosNuevos : []) {
      const rr = await guardarRefuerzo(r.fecha, { turno: r.turno, cupos: r.cupos });
      if (rr.error !== null) {
        setOcupado(false);
        void cargarSemana();
        return setAviso({ tono: 'error', texto: rr.error });
      }
    }
    setOcupado(false);
    if (res.error !== null) return setAviso({ tono: 'error', texto: res.error });
    setTurnos((prev) => [...prev, ...nuevos]);
    setRefuerzos((prev) => [...prev, ...refuerzosNuevos]);
    setAviso({
      tono: 'ok',
      texto: `${nuevos.length} ${nuevos.length === 1 ? 'turno completado' : 'turnos completados'} (${
        origen === 'HABITUAL' ? 'turnos habituales' : 'copiados de la semana anterior, sin ausencias ni reemplazos'
      }). Lo que ya estaba cargado no se tocó.`,
    });
  }

  const esEstaSemana = lunes === lunesDe(hoy);
  const cargando = (cargandoMucamas && !listaMucamas) || (cargandoSemana && !turnos.length && !errorSemana);
  const error = errorMucamas ?? errorSemana;
  const dia = dias[diaMovil] ?? dias[0]!;
  const cobDia = coberturas[diaMovil];
  const refDia = refuerzos.find((r) => r.fecha === dia);
  const secciones = (['FIJO', 'REFUERZO'] as const).filter((p) => grupos[p].length > 0);
  const abrir = (m: Mucama, fecha: string, i: number) => setCelda({ mucama: m, fecha, indiceDia: i });

  const etiquetaRefuerzo = (f: string, i: number) => {
    const r = refuerzos.find((x) => x.fecha === f);
    const c = coberturas[i]?.refuerzo;
    return r && c ? `Refuerzo ${TURNO_CORTO[r.turno].toLowerCase()} ${c.cubiertos}/${c.cupos}` : '+ Refuerzo';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1" role="group" aria-label="Semana">
          <button type="button" onClick={() => setLunes((l) => sumarDias(l, -7))} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50" aria-label="Semana anterior">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <p className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-900 sm:text-base lg:w-64 lg:flex-none" aria-live="polite">
            <span className="block text-xs font-medium text-slate-500">{esEstaSemana ? 'Esta semana' : 'Semana'}</span>
            {etiquetaSemana(lunes)}
          </p>
          <button type="button" onClick={() => setLunes((l) => sumarDias(l, 7))} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50" aria-label="Semana siguiente">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
          {!esEstaSemana && (
            <button type="button" onClick={() => setLunes(lunesDe(hoy))} className="ml-1 h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-teal-700 hover:bg-teal-50">
              Hoy
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button type="button" onClick={() => setGenerar(true)} disabled={ocupado || !mucamas.some((m) => m.activa)} className="btn-primary col-span-2 h-11 px-3 text-sm">
            <Wand className="h-4 w-4" aria-hidden /> Generar semana
          </button>
          <button type="button" onClick={() => setGestor(true)} className="btn-secondary h-11 px-3 text-sm">
            <Users className="h-4 w-4" aria-hidden /> Mucamas
          </button>
          <button type="button" onClick={() => void completar('HABITUAL')} disabled={ocupado || !visibles.length} className="btn-secondary h-11 px-3 text-sm">
            <CalendarRange className="h-4 w-4" aria-hidden /> Usar habituales
          </button>
          <button type="button" onClick={() => void completar('ANTERIOR')} disabled={ocupado || !visibles.length} className="btn-secondary h-11 px-3 text-sm">
            <CopyPlus className="h-4 w-4" aria-hidden /> Copiar sem. anterior
          </button>
          <button type="button" onClick={() => setWhatsapp(true)} disabled={!visibles.length} className="btn h-11 border border-emerald-200 bg-emerald-50 px-3 text-sm text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">
            <MessageCircle className="h-4 w-4" aria-hidden /> Copiar para WhatsApp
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

      {cargando ? (
        <LoadingState texto="Cargando turnos…" />
      ) : error ? (
        <ErrorState
          mensaje={error}
          onRetry={() => {
            void recargarMucamas();
            void cargarSemana();
          }}
        />
      ) : visibles.length === 0 ? (
        <Card>
          <EmptyState
            titulo="Todavía no hay mucamas"
            texto="Agregá el plantel fijo y las de refuerzo, y armá la semana con “Generar semana”."
            action={
              <button type="button" onClick={() => setGestor(true)} className="btn-primary">
                <Users className="h-5 w-5" aria-hidden /> Agregar mucamas
              </button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Celular: un día a la vez; cada mucama con su turno, que se toca para cambiarlo */}
          <div className="space-y-4 md:hidden">
            <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Día">
              {dias.map((f, i) => {
                const on = i === diaMovil;
                const alerta = coberturas[i] ? resumenCobertura(coberturas[i]).alerta : false;
                return (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${DIAS_LARGOS[i]} ${ddmm(f)}${alerta ? ', falta cubrir' : ''}`}
                    onClick={() => setDiaMovil(i)}
                    className={`relative flex h-14 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition ${
                      on ? 'border-slate-900 bg-slate-900 text-white' : f === hoy ? 'border-teal-300 bg-teal-50 text-teal-800' : 'border-slate-200/80 bg-white text-slate-600'
                    }`}
                  >
                    <span>{DIAS_INICIAL[i]}</span>
                    <span className="text-base tabular-nums">{Number(f.slice(8, 10))}</span>
                    {alerta && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden />}
                  </button>
                );
              })}
            </div>

            <Card className="p-3">
              <div className="mb-1 px-1">
                <h3 className="font-semibold text-slate-900">
                  {DIAS_LARGOS[diaMovil]} {ddmm(dia)}
                </h3>
                {cobDia && (
                  <p className={`text-xs ${resumenCobertura(cobDia).alerta ? 'font-medium text-rose-700' : 'text-slate-500'}`}>{resumenCobertura(cobDia).texto}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDiaRef({ fecha: dia, indiceDia: diaMovil })}
                className={`mb-2 flex h-11 w-full items-center justify-center rounded-xl border text-sm font-semibold ${
                  refDia ? 'border-teal-300 bg-teal-50 text-teal-800' : 'border-dashed border-slate-300 text-slate-500'
                }`}
              >
                {etiquetaRefuerzo(dia, diaMovil)}
              </button>
              {secciones.map((p) => (
                <div key={p}>
                  <p className="px-1 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{PLANTEL_LABEL[p]}</p>
                  <ul className="divide-y divide-slate-100">
                    {grupos[p].map((m) => {
                      const v = vistaCelda(mapa.get(claveTurno(m.id, dia)), nombre);
                      return (
                        <li key={m.id} className="flex items-center gap-2 py-1.5">
                          <p className="min-w-0 flex-1 truncate px-1 text-sm font-semibold text-slate-800">
                            {m.nombre}
                            {!m.activa && <span className="ml-1 text-xs font-normal text-slate-400">(archivada)</span>}
                          </p>
                          <button
                            type="button"
                            onClick={() => abrir(m, dia, diaMovil)}
                            aria-label={`${m.nombre}, ${DIAS_LARGOS[diaMovil]}: ${v.aria}. Tocar para cambiar`}
                            className={`flex min-h-[3rem] w-40 shrink-0 flex-col items-center justify-center rounded-xl border px-2 text-sm font-semibold leading-tight ${v.clase}`}
                          >
                            <span>{v.principal}</span>
                            {v.chico && <span className="max-w-full truncate text-[11px] font-normal opacity-80">{v.chico}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </Card>

            {/* Vistazo de la semana completa (solo lectura) */}
            <Card className="p-3">
              <p className="mb-2 px-1 text-sm font-semibold text-slate-700">Semana completa</p>
              <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs">
                <thead>
                  <tr>
                    <th className="w-[5.5rem]" aria-hidden />
                    {dias.map((f, i) => (
                      <th key={f} scope="col" className={`py-1 font-semibold ${i === diaMovil ? 'text-slate-900' : 'text-slate-500'}`}>
                        {DIAS_INICIAL[i]}
                      </th>
                    ))}
                  </tr>
                </thead>
                {secciones.map((p) => (
                  <tbody key={p}>
                    {secciones.length > 1 && (
                      <tr>
                        <th colSpan={8} scope="rowgroup" className="pt-1 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          {PLANTEL_LABEL[p]}
                        </th>
                      </tr>
                    )}
                    {grupos[p].map((m) => (
                      <tr key={m.id}>
                        <th scope="row" className="truncate pr-1 text-left font-medium text-slate-700">
                          {m.nombre}
                        </th>
                        {dias.map((f, i) => {
                          const v = vistaCelda(mapa.get(claveTurno(m.id, f)), nombre);
                          return (
                            <td key={f} className={`h-7 rounded-md border font-semibold ${v.clase}`} title={`${DIAS_LARGOS[i]}: ${v.aria}`}>
                              <span aria-hidden>{v.inicial}</span>
                              <span className="sr-only">{v.aria}</span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
              <p className="mt-2 px-1 text-[11px] text-slate-500">M Mañana · T Tarde · TN Tarde-noche · N Noche · D Doble · F Franco · A Ausente · S Suspendida · recuadro verde = refuerzo</p>
            </Card>
          </div>

          {/* Compu y tablet: grilla completa; cada casillero abre sus opciones */}
          <Card className="hidden overflow-x-auto p-3 md:block">
            <table className="w-full table-fixed border-separate border-spacing-1">
              <thead>
                <tr>
                  <th scope="col" className="w-36 px-2 text-left text-sm font-semibold text-slate-500">
                    Mucama
                  </th>
                  {dias.map((f, i) => (
                    <th key={f} scope="col" className={`rounded-lg px-1 py-1.5 text-center text-sm ${f === hoy ? 'bg-teal-50 text-teal-800' : 'text-slate-600'}`}>
                      <span className="block font-semibold">{DIAS_CORTOS[i]}</span>
                      <span className="block text-xs font-normal tabular-nums text-slate-500">{ddmm(f)}</span>
                      <button
                        type="button"
                        onClick={() => setDiaRef({ fecha: f, indiceDia: i })}
                        className={`mt-1 h-8 w-full rounded-md border px-1 text-[11px] font-semibold leading-tight ${
                          refuerzos.some((r) => r.fecha === f) ? 'border-teal-300 bg-teal-50 text-teal-800' : 'border-dashed border-slate-300 font-medium text-slate-400 hover:text-slate-600'
                        }`}
                        aria-label={`Refuerzo del ${DIAS_LARGOS[i]!.toLowerCase()}: ${etiquetaRefuerzo(f, i)}`}
                      >
                        {etiquetaRefuerzo(f, i)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              {secciones.map((p) => (
                <tbody key={p}>
                  <tr>
                    <th colSpan={8} scope="rowgroup" className="px-2 pb-0.5 pt-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {PLANTEL_LABEL[p]}
                    </th>
                  </tr>
                  {grupos[p].map((m) => (
                    <tr key={m.id}>
                      <th scope="row" className="truncate px-2 text-left text-sm font-semibold text-slate-800">
                        {m.nombre}
                        {!m.activa && <span className="block text-xs font-normal text-slate-400">archivada</span>}
                      </th>
                      {dias.map((f, i) => {
                        const v = vistaCelda(mapa.get(claveTurno(m.id, f)), nombre);
                        return (
                          <td key={f}>
                            <button
                              type="button"
                              onClick={() => abrir(m, f, i)}
                              aria-label={`${m.nombre}, ${DIAS_LARGOS[i]} ${ddmm(f)}: ${v.aria}. Tocar para cambiar`}
                              className={`flex h-14 w-full flex-col items-center justify-center rounded-lg border px-1 text-sm font-semibold leading-tight transition hover:brightness-95 ${v.clase}`}
                            >
                              <span>{v.principal}</span>
                              {v.chico && <span className="max-w-full truncate text-[11px] font-normal opacity-80">{v.chico}</span>}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              ))}
              <tbody>
                <tr>
                  <th scope="row" className="px-2 pt-1 text-left text-xs font-medium text-slate-500">
                    Cobertura
                  </th>
                  {coberturas.map((c, i) => {
                    const r = resumenCobertura(c);
                    return (
                      <td key={dias[i]} className={`px-1 pt-1 text-center text-[11px] leading-tight ${r.alerta ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
                        {r.texto}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
            <p className="mt-2 px-2 text-xs text-slate-500">
              Tocá un casillero para elegir el turno, marcar ausencia o suspensión y reemplazar. Los refuerzos se ven con recuadro verde. Se guarda solo.
            </p>
          </Card>
        </>
      )}

      <MucamasSheet
        abierto={gestor}
        mucamas={mucamas}
        onClose={() => setGestor(false)}
        onCambio={(m) => setMucamas((prev) => (prev?.some((x) => x.id === m.id) ? prev.map((x) => (x.id === m.id ? m : x)) : [...(prev ?? []), m]))}
      />
      <WhatsappSheet abierto={whatsapp} lunes={lunes} mucamas={visibles} turnos={mapa} refuerzos={refuerzos} onClose={() => setWhatsapp(false)} />
      {celda && <CeldaTurnoSheet celda={celda} mapa={mapa} mucamas={mucamas} onClose={() => setCelda(null)} acciones={accionesCelda(celda)} />}
      {diaRef && (
        <RefuerzoDiaSheet
          dia={diaRef}
          config={refuerzos.find((r) => r.fecha === diaRef.fecha)}
          mucamas={mucamas}
          mapa={mapa}
          onClose={() => setDiaRef(null)}
          acciones={accionesRefuerzo(diaRef.fecha)}
        />
      )}
      <GenerarSemanaSheet
        abierto={generar}
        lunes={lunes}
        mucamas={mucamas}
        refuerzosSemana={refuerzos}
        turnosCargados={turnos.length}
        onClose={() => setGenerar(false)}
        onGuardar={async (s) => {
          const res = await guardarSemana(lunes, s.turnos, s.refuerzos);
          if (res.error !== null) return res.error;
          setTurnos(s.turnos);
          setRefuerzos(s.refuerzos);
          setGenerar(false);
          setAviso({
            tono: 'ok',
            texto: `Semana generada: ${s.turnos.length} casilleros${s.avisos.length ? ` (${s.avisos.length} ${s.avisos.length === 1 ? 'aviso' : 'avisos'} para revisar)` : ''}. Tocá cualquier casillero para ajustarlo.`,
          });
          return null;
        }}
      />
    </div>
  );
}
