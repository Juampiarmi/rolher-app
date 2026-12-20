'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, CopyPlus, MessageCircle, Users } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { MucamasSheet } from '@/components/hotel/MucamasSheet';
import { WhatsappSheet } from '@/components/hotel/WhatsappSheet';
import { fetchMucamas, fetchTurnos, guardarTurno, guardarTurnos } from '@/lib/hotelData';
import {
  claveTurno,
  completarVacios,
  DIAS_CORTOS,
  DIAS_INICIAL,
  DIAS_LARGOS,
  diasDeSemana,
  esTurno,
  etiquetaSemana,
  lunesDe,
  mapaTurnos,
  mucamasDeSemana,
  OPCIONES_TURNO,
  resumenDia,
  siguienteTurno,
  TURNO_CLASES,
  TURNO_CORTO,
  TURNO_INICIAL,
  TURNO_LABEL,
  type Mucama,
  type TurnoAsignado,
  type TurnoCelda,
} from '@/lib/hotel';
import { hoyISO, sumarDias } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ESPERA_GUARDADO_MS = 450;

export function TurnosMucamas() {
  const hoy = hoyISO();
  const [lunes, setLunes] = useState(() => lunesDe(hoy));
  const dias = useMemo(() => diasDeSemana(lunes), [lunes]);
  const [diaMovil, setDiaMovil] = useState(() => Math.max(0, dias.indexOf(hoy)));
  const [turnos, setTurnos] = useState<TurnoAsignado[]>([]);
  const [cargandoSemana, setCargandoSemana] = useState(true);
  const [errorSemana, setErrorSemana] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const [gestor, setGestor] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const { data: listaMucamas, setData: setMucamas, error: errorMucamas, cargando: cargandoMucamas, recargar: recargarMucamas } = useAsync(fetchMucamas);
  const mucamas = useMemo(() => listaMucamas ?? [], [listaMucamas]);

  const pedido = useRef(0);
  const cargarSemana = useCallback(async () => {
    const id = ++pedido.current;
    setCargandoSemana(true);
    setErrorSemana(null);
    const res = await fetchTurnos(dias[0]!, dias[6]!);
    if (id !== pedido.current) return; // llegó tarde: ya se pidió otra semana
    setCargandoSemana(false);
    if (res.error !== null) return setErrorSemana(res.error);
    setTurnos(res.data);
  }, [dias]);

  useEffect(() => {
    void cargarSemana();
    setDiaMovil(Math.max(0, dias.indexOf(hoyISO())));
  }, [cargarSemana, dias]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const mapa = useMemo(() => mapaTurnos(turnos), [turnos]);
  const visibles = useMemo(() => mucamasDeSemana(mucamas, turnos, dias), [mucamas, turnos, dias]);

  // ---- Guardado: se aplica al instante en pantalla y se guarda tras una pausa corta
  // (tocar varias veces para rotar no dispara un pedido por toque).
  const pendientes = useRef(new Map<string, { mucamaId: string; fecha: string; turno: TurnoCelda; timer: ReturnType<typeof setTimeout> }>());

  const persistir = useCallback(
    async (mucamaId: string, fecha: string, turno: TurnoCelda) => {
      const res = await guardarTurno(mucamaId, fecha, turno);
      if (res.error !== null) {
        setAviso({ tono: 'error', texto: `No se guardó el turno: ${res.error}` });
        void cargarSemana();
      }
    },
    [cargarSemana],
  );

  // Al cambiar de semana o salir, se guardan en el acto los cambios en espera.
  useEffect(() => {
    const mapaPendientes = pendientes.current;
    return () => {
      for (const p of mapaPendientes.values()) {
        clearTimeout(p.timer);
        void persistir(p.mucamaId, p.fecha, p.turno);
      }
      mapaPendientes.clear();
    };
  }, [lunes, persistir]);

  const asignar = (m: Mucama, fecha: string, turno: TurnoCelda) => {
    setTurnos((prev) => {
      const resto = prev.filter((t) => !(t.mucama_id === m.id && t.fecha === fecha));
      return esTurno(turno) ? [...resto, { mucama_id: m.id, fecha, turno }] : resto;
    });
    const k = claveTurno(m.id, fecha);
    const previo = pendientes.current.get(k);
    if (previo) clearTimeout(previo.timer);
    const timer = setTimeout(() => {
      pendientes.current.delete(k);
      void persistir(m.id, fecha, turno);
    }, ESPERA_GUARDADO_MS);
    pendientes.current.set(k, { mucamaId: m.id, fecha, turno, timer });
  };

  const actual = (m: Mucama, fecha: string): TurnoCelda => mapa.get(claveTurno(m.id, fecha)) ?? 'LIBRE';

  async function completar(origen: 'HABITUAL' | 'ANTERIOR') {
    setOcupado(true);
    let nuevos: TurnoAsignado[];
    const activas = visibles.filter((m) => m.activa);
    if (origen === 'HABITUAL') {
      nuevos = completarVacios(activas, dias, mapa, (m, i) => m.semana_habitual[i] ?? 'LIBRE');
    } else {
      const previos = diasDeSemana(sumarDias(lunes, -7));
      const res = await fetchTurnos(previos[0]!, previos[6]!);
      if (res.error !== null) {
        setOcupado(false);
        return setAviso({ tono: 'error', texto: res.error });
      }
      const mapaPrevio = mapaTurnos(res.data);
      nuevos = completarVacios(activas, dias, mapa, (m, i) => mapaPrevio.get(claveTurno(m.id, previos[i]!)) ?? 'LIBRE');
    }
    if (!nuevos.length) {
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
    setOcupado(false);
    if (res.error !== null) return setAviso({ tono: 'error', texto: res.error });
    setTurnos((prev) => [...prev, ...nuevos]);
    setAviso({
      tono: 'ok',
      texto: `${nuevos.length} ${nuevos.length === 1 ? 'turno completado' : 'turnos completados'} (${
        origen === 'HABITUAL' ? 'turnos habituales' : 'copiados de la semana anterior'
      }). Lo que ya estaba cargado no se tocó.`,
    });
  }

  const esEstaSemana = lunes === lunesDe(hoy);
  const cargando = (cargandoMucamas && !listaMucamas) || (cargandoSemana && !turnos.length && !errorSemana);
  const error = errorMucamas ?? errorSemana;
  const dia = dias[diaMovil] ?? dias[0]!;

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
            texto="Agregá el equipo con sus turnos habituales y armá la semana con un toque."
            action={
              <button type="button" onClick={() => setGestor(true)} className="btn-primary">
                <Users className="h-5 w-5" aria-hidden /> Agregar mucamas
              </button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Celular: un día a la vez, con botones grandes por mucama */}
          <div className="space-y-4 md:hidden">
            <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Día">
              {dias.map((f, i) => {
                const on = i === diaMovil;
                return (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${DIAS_LARGOS[i]} ${ddmm(f)}`}
                    onClick={() => setDiaMovil(i)}
                    className={`flex h-14 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition ${
                      on ? 'border-slate-900 bg-slate-900 text-white' : f === hoy ? 'border-teal-300 bg-teal-50 text-teal-800' : 'border-slate-200/80 bg-white text-slate-600'
                    }`}
                  >
                    <span>{DIAS_INICIAL[i]}</span>
                    <span className="text-base tabular-nums">{Number(f.slice(8, 10))}</span>
                  </button>
                );
              })}
            </div>

            <Card className="p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
                <h3 className="font-semibold text-slate-900">
                  {DIAS_LARGOS[diaMovil]} {ddmm(dia)}
                </h3>
                <p className="truncate text-xs text-slate-500">{resumenDia(visibles, mapa, dia)}</p>
              </div>
              <ul className="divide-y divide-slate-100">
                {visibles.map((m) => {
                  const t = actual(m, dia);
                  return (
                    <li key={m.id} className="py-2.5">
                      <p className="mb-1.5 px-1 text-sm font-semibold text-slate-800">
                        {m.nombre}
                        {!m.activa && <span className="ml-1 text-xs font-normal text-slate-400">(archivada)</span>}
                      </p>
                      <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={`Turno de ${m.nombre} el ${DIAS_LARGOS[diaMovil]}`}>
                        {OPCIONES_TURNO.map((op) => {
                          const on = t === op;
                          return (
                            <button
                              key={op}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              aria-label={TURNO_LABEL[op]}
                              onClick={() => asignar(m, dia, op)}
                              className={`h-11 rounded-lg border px-0.5 text-[13px] font-semibold transition ${
                                on ? `${TURNO_CLASES[op]} ring-2 ring-slate-900/70 ring-offset-1` : 'border-slate-200/80 bg-white text-slate-500'
                              }`}
                            >
                              {op === 'LIBRE' ? 'Libre' : TURNO_CORTO[op]}
                            </button>
                          );
                        })}
                      </div>
                    </li>
                  );
                })}
              </ul>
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
                <tbody>
                  {visibles.map((m) => (
                    <tr key={m.id}>
                      <th scope="row" className="truncate pr-1 text-left font-medium text-slate-700">
                        {m.nombre}
                      </th>
                      {dias.map((f, i) => {
                        const t = actual(m, f);
                        return (
                          <td key={f} className={`h-7 rounded-md border font-semibold ${TURNO_CLASES[t]}`} title={`${DIAS_LARGOS[i]}: ${TURNO_LABEL[t]}`}>
                            <span aria-hidden>{TURNO_INICIAL[t]}</span>
                            <span className="sr-only">{TURNO_LABEL[t]}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>

          {/* Compu y tablet: grilla completa; cada casillero rota al tocarlo */}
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
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibles.map((m) => (
                  <tr key={m.id}>
                    <th scope="row" className="truncate px-2 text-left text-sm font-semibold text-slate-800">
                      {m.nombre}
                      {!m.activa && <span className="block text-xs font-normal text-slate-400">archivada</span>}
                    </th>
                    {dias.map((f, i) => {
                      const t = actual(m, f);
                      return (
                        <td key={f}>
                          <button
                            type="button"
                            onClick={() => asignar(m, f, siguienteTurno(t))}
                            onContextMenu={(e) => {
                              // Clic derecho: volver a Libre de una.
                              e.preventDefault();
                              asignar(m, f, 'LIBRE');
                            }}
                            aria-label={`${m.nombre}, ${DIAS_LARGOS[i]} ${ddmm(f)}: ${TURNO_LABEL[t]}. Tocar para cambiar`}
                            className={`h-12 w-full rounded-lg border text-sm font-semibold transition hover:brightness-95 ${TURNO_CLASES[t]}`}
                          >
                            {t === 'LIBRE' ? '+' : TURNO_CORTO[t]}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="px-2 text-left text-xs font-medium text-slate-500">
                    Resumen
                  </th>
                  {dias.map((f) => (
                    <td key={f} className="px-1 pt-1 text-center text-[11px] leading-tight text-slate-500">
                      {resumenDia(visibles, mapa, f)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="mt-2 px-2 text-xs text-slate-500">
              Tocá un casillero para rotar: Libre → Mañana → Tarde → Doble → Franco → Libre. Clic derecho lo deja Libre. Se guarda solo.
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
      <WhatsappSheet abierto={whatsapp} lunes={lunes} mucamas={visibles} turnos={mapa} onClose={() => setWhatsapp(false)} />
    </div>
  );
}
