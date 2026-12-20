'use client';

import { useEffect, useState } from 'react';
import { ArrowLeftRight, Loader2, RotateCcw, UserX } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import {
  CLASE_AUSENTE,
  claveTurno,
  ddmm,
  DIAS_LARGOS,
  ESTADO_LABEL,
  opcionesReemplazo,
  OPCIONES_TURNO,
  reemplazoDe,
  TURNO_CLASES,
  TURNO_HORARIO,
  TURNO_LABEL,
  trabaja,
  type MotivoAusencia,
  type Mucama,
  type TurnoAsignado,
  type TurnoCelda,
} from '@/lib/hotelTurnos';

export interface CeldaElegida {
  mucama: Mucama;
  fecha: string;
  indiceDia: number;
}

/** Cada acción devuelve null si salió bien o el mensaje de error. */
export interface AccionesCelda {
  onTurno: (turno: TurnoCelda, refuerzo: boolean) => Promise<string | null>;
  onAusencia: (motivo: MotivoAusencia) => Promise<string | null>;
  onReemplazo: (reemplazoId: string, motivo: MotivoAusencia) => Promise<string | null>;
  onQuitarAusencia: () => Promise<string | null>;
}

const MOTIVOS: MotivoAusencia[] = ['AUSENTE', 'SUSPENDIDA'];

/** Casillero de la grilla: turno, refuerzo, ausencia / suspensión y reemplazo rápido. */
export function CeldaTurnoSheet({
  celda,
  mapa,
  mucamas,
  onClose,
  acciones,
}: {
  celda: CeldaElegida | null;
  mapa: Map<string, TurnoAsignado>;
  mucamas: readonly Mucama[];
  onClose: () => void;
  acciones: AccionesCelda;
}) {
  const [reemplazando, setReemplazando] = useState(false);
  const [motivo, setMotivo] = useState<MotivoAusencia>('AUSENTE');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReemplazando(false);
    setMotivo('AUSENTE');
    setError(null);
  }, [celda]);

  if (!celda) return null;
  const { mucama, fecha, indiceDia } = celda;
  const t = mapa.get(claveTurno(mucama.id, fecha));
  const actual: TurnoCelda = t?.turno ?? 'LIBRE';
  const ausente = !!t && t.estado !== 'ASIGNADO';
  const cubre = ausente ? reemplazoDe(mapa.values(), mucama.id, fecha) : undefined;
  const nombre = (id: string | null | undefined) => mucamas.find((m) => m.id === id)?.nombre ?? 'otra mucama';

  async function correr(accion: () => Promise<string | null>) {
    setOcupado(true);
    setError(null);
    const err = await accion();
    setOcupado(false);
    if (err) setError(err);
    else onClose();
  }

  const opciones = reemplazando ? opcionesReemplazo(mucamas, mapa, fecha, mucama.id) : [];

  return (
    <Sheet abierto onClose={onClose} titulo={`${mucama.nombre} · ${DIAS_LARGOS[indiceDia]} ${ddmm(fecha)}`} bloqueado={ocupado}>
      <div className="space-y-5">
        <div className={`rounded-xl border px-4 py-3 ${ausente ? CLASE_AUSENTE : TURNO_CLASES[actual]}`}>
          <p className="font-semibold">
            {ausente ? `${ESTADO_LABEL[t.estado]} · turno ${TURNO_LABEL[t.turno].toLowerCase()}` : actual === 'LIBRE' ? 'Sin turno asignado' : TURNO_LABEL[actual]}
            {t && !ausente && TURNO_HORARIO[t.turno] ? <span className="font-normal"> · {TURNO_HORARIO[t.turno]}</span> : null}
          </p>
          {(t?.refuerzo || t?.reemplaza_a || ausente) && (
            <p className="mt-0.5 text-sm">
              {[
                t?.refuerzo ? 'Refuerzo (turno extra del día)' : null,
                t?.reemplaza_a ? `Reemplaza a ${nombre(t.reemplaza_a)}` : null,
                ausente ? (cubre ? `La cubre ${nombre(cubre.mucama_id)}` : 'Turno sin cubrir') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
            {error}
          </p>
        )}

        {ausente ? (
          <button type="button" disabled={ocupado} onClick={() => void correr(acciones.onQuitarAusencia)} className="btn-secondary w-full">
            <RotateCcw className="h-5 w-5" aria-hidden />
            {cubre ? `Quitar ${ESTADO_LABEL[t.estado].toLowerCase()} (se saca el reemplazo de ${nombre(cubre.mucama_id)})` : `Quitar ${ESTADO_LABEL[t.estado].toLowerCase()}: vuelve a trabajar`}
          </button>
        ) : (
          !reemplazando && (
            <fieldset disabled={ocupado}>
              <legend className="label">Turno</legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Turno de ${mucama.nombre}`}>
                {OPCIONES_TURNO.map((op) => {
                  const on = actual === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => void correr(() => acciones.onTurno(op, op === actual ? !!t?.refuerzo : false))}
                      className={`flex min-h-[3.25rem] flex-col items-center justify-center rounded-xl border px-2 text-sm font-semibold leading-tight transition ${
                        on ? `${TURNO_CLASES[op]} ring-2 ring-slate-900/70 ring-offset-1` : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
                      } ${op === 'LIBRE' ? 'col-span-2' : ''}`}
                    >
                      {op === 'LIBRE' ? 'Libre (sin turno)' : TURNO_LABEL[op]}
                      {op !== 'LIBRE' && op !== 'FRANCO' && <span className="text-xs font-normal opacity-80">{TURNO_HORARIO[op]}</span>}
                    </button>
                  );
                })}
              </div>
              {t && t.turno !== 'FRANCO' && (
                <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={t.refuerzo}
                    onChange={() => void correr(() => acciones.onTurno(t.turno, !t.refuerzo))}
                    className="h-5 w-5 rounded border-slate-300 text-teal-700"
                  />
                  Es refuerzo (turno extra, aparte del plantel del día)
                </label>
              )}
            </fieldset>
          )
        )}

        {(trabaja(t) || (ausente && !cubre)) && (
          <section aria-label="Novedades">
            {!reemplazando ? (
              <>
                <p className="label">Novedad</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {!ausente &&
                    MOTIVOS.map((m) => (
                      <button key={m} type="button" disabled={ocupado} onClick={() => void correr(() => acciones.onAusencia(m))} className="btn-secondary text-rose-700">
                        <UserX className="h-5 w-5" aria-hidden /> {ESTADO_LABEL[m]}
                      </button>
                    ))}
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      setMotivo(ausente ? (t.estado as MotivoAusencia) : 'AUSENTE');
                      setReemplazando(true);
                    }}
                    className={`btn border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 ${ausente ? 'sm:col-span-3' : ''}`}
                  >
                    <ArrowLeftRight className="h-5 w-5" aria-hidden /> Reemplazar por…
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                {!ausente && (
                  <div>
                    <p className="label">Motivo</p>
                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Motivo">
                      {MOTIVOS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={motivo === m}
                          onClick={() => setMotivo(m)}
                          className={`h-12 rounded-xl border text-base font-semibold transition ${
                            motivo === m ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-slate-200/80 bg-white text-slate-600'
                          }`}
                        >
                          {ESTADO_LABEL[m]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <p className="label">¿Quién cubre el turno de {mucama.nombre}?</p>
                  <ul className="space-y-2" aria-label="Mucamas para el reemplazo">
                    {opciones.map((o) => (
                      <li key={o.mucama.id}>
                        <button
                          type="button"
                          disabled={!o.disponible || ocupado}
                          onClick={() => void correr(() => acciones.onReemplazo(o.mucama.id, motivo))}
                          className="flex min-h-[3rem] w-full items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 text-left transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60"
                        >
                          <span className="font-semibold text-slate-900">
                            {o.mucama.nombre}
                            {o.mucama.plantel === 'REFUERZO' && <span className="ml-1.5 text-xs font-medium text-slate-500">refuerzo</span>}
                          </span>
                          <span className="shrink-0 text-sm text-slate-500">{o.detalle}</span>
                        </button>
                      </li>
                    ))}
                    {!opciones.length && <li className="text-sm text-slate-500">No hay otras mucamas activas.</li>}
                  </ul>
                </div>
                <button type="button" onClick={() => setReemplazando(false)} disabled={ocupado} className="btn-secondary w-full">
                  Volver
                </button>
              </div>
            )}
          </section>
        )}

        {ocupado && (
          <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Guardando…
          </p>
        )}
      </div>
    </Sheet>
  );
}
