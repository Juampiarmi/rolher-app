'use client';

import { useEffect, useId, useState } from 'react';
import { Loader2, UserPlus, X } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import {
  claveTurno,
  ddmm,
  DIAS_LARGOS,
  opcionesReemplazo,
  TURNO_CORTO,
  TURNO_HORARIO,
  TURNOS_OPERATIVOS,
  type DiaRefuerzo,
  type Mucama,
  type TurnoAsignado,
  type TurnoOperativo,
} from '@/lib/hotelTurnos';

export interface AccionesRefuerzo {
  onConfig: (dia: Omit<DiaRefuerzo, 'fecha'> | null) => Promise<string | null>;
  onAsignar: (mucamaId: string, turno: TurnoOperativo) => Promise<string | null>;
  onQuitar: (mucamaId: string) => Promise<string | null>;
}

/** Refuerzo de un día: si lleva, en qué turno, cuántas personas y quién lo cubre. */
export function RefuerzoDiaSheet({
  dia,
  config,
  mucamas,
  mapa,
  onClose,
  acciones,
}: {
  dia: { fecha: string; indiceDia: number } | null;
  config: DiaRefuerzo | undefined;
  mucamas: readonly Mucama[];
  mapa: Map<string, TurnoAsignado>;
  onClose: () => void;
  acciones: AccionesRefuerzo;
}) {
  const uid = useId();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [dia]);
  if (!dia) return null;

  const { fecha, indiceDia } = dia;
  const turno: TurnoOperativo = config?.turno ?? 'NOCHE';
  const cubren = mucamas
    .map((m) => ({ m, t: mapa.get(claveTurno(m.id, fecha)) }))
    .filter((x): x is { m: Mucama; t: TurnoAsignado } => !!x.t?.refuerzo);
  const opciones = opcionesReemplazo(mucamas, mapa, fecha, '');

  async function correr(accion: () => Promise<string | null>) {
    setOcupado(true);
    setError(null);
    const err = await accion();
    setOcupado(false);
    if (err) setError(err);
  }

  return (
    <Sheet abierto onClose={onClose} titulo={`Refuerzo · ${DIAS_LARGOS[indiceDia]} ${ddmm(fecha)}`} bloqueado={ocupado}>
      <div className="space-y-5">
        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-4 font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={!!config}
            disabled={ocupado}
            onChange={() => void correr(() => acciones.onConfig(config ? null : { turno, cupos: 1 }))}
            className="h-5 w-5 rounded border-slate-300 text-teal-700"
          />
          Este día lleva refuerzo
        </label>

        {config && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-turno`} className="label">
                Turno del refuerzo
              </label>
              <select
                id={`${uid}-turno`}
                value={config.turno}
                disabled={ocupado}
                onChange={(e) => void correr(() => acciones.onConfig({ ...config, turno: e.target.value as TurnoOperativo }))}
                className="input"
              >
                {TURNOS_OPERATIVOS.map((t) => (
                  <option key={t} value={t}>
                    {TURNO_CORTO[t]} ({TURNO_HORARIO[t]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${uid}-cupos`} className="label">
                Personas de refuerzo
              </label>
              <select
                id={`${uid}-cupos`}
                value={config.cupos}
                disabled={ocupado}
                onChange={(e) => void correr(() => acciones.onConfig({ ...config, cupos: Number(e.target.value) }))}
                className="input"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
            {error}
          </p>
        )}

        <section>
          <p className="label">
            Cubren el refuerzo{config ? ` (${cubren.length} de ${config.cupos})` : ''}
          </p>
          {cubren.length ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
              {cubren.map(({ m, t }) => (
                <li key={m.id} className="flex items-center gap-2 py-1 pl-4 pr-1">
                  <p className="min-w-0 flex-1 truncate">
                    <span className="font-semibold text-slate-900">{m.nombre}</span>{' '}
                    <span className="text-sm text-slate-500">
                      {TURNO_CORTO[t.turno]} {TURNO_HORARIO[t.turno]}
                      {t.estado !== 'ASIGNADO' ? ' · ausente' : ''}
                    </span>
                  </p>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => void correr(() => acciones.onQuitar(m.id))}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    aria-label={`Quitar a ${m.nombre} del refuerzo`}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Todavía nadie.</p>
          )}
        </section>

        <section>
          <p className="label">Asignar refuerzo ({TURNO_CORTO[turno].toLowerCase()})</p>
          <ul className="space-y-2" aria-label="Mucamas para el refuerzo">
            {opciones.map((o) => (
              <li key={o.mucama.id}>
                <button
                  type="button"
                  disabled={!o.disponible || ocupado}
                  onClick={() => void correr(() => acciones.onAsignar(o.mucama.id, turno))}
                  className="flex min-h-[3rem] w-full items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 text-left transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60"
                >
                  <span className="flex items-center gap-2 font-semibold text-slate-900">
                    <UserPlus className="h-4 w-4 text-slate-400" aria-hidden />
                    {o.mucama.nombre}
                    {o.mucama.plantel === 'REFUERZO' && <span className="text-xs font-medium text-slate-500">refuerzo</span>}
                  </span>
                  <span className="shrink-0 text-sm text-slate-500">{o.detalle}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {ocupado && (
          <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Guardando…
          </p>
        )}
      </div>
    </Sheet>
  );
}
