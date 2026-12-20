'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Wand } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { fetchTurnos } from '@/lib/hotelData';
import { sumarDias } from '@/lib/format';
import {
  claveTurno,
  DIAS_CORTOS,
  DIAS_INICIAL,
  DIAS_LARGOS,
  diasDeSemana,
  etiquetaSemana,
  generarSemana,
  mapaTurnos,
  PLANTEL_LABEL,
  porPlantel,
  PUESTO_LABEL,
  TURNO_CLASES,
  TURNO_CORTO,
  TURNO_HORARIO,
  TURNO_INICIAL,
  TURNO_LABEL,
  TURNOS_OPERATIVOS,
  type DiaRefuerzo,
  type Mucama,
  type SemanaGenerada,
  type TurnoAsignado,
  type TurnoOperativo,
} from '@/lib/hotelTurnos';

/** "Generar semana": elegir quién trabaja y armar Lunes a Domingo con la lógica del cuadro operativo. */
export function GenerarSemanaSheet({
  abierto,
  lunes,
  mucamas,
  refuerzosSemana,
  turnosCargados,
  onClose,
  onGuardar,
}: {
  abierto: boolean;
  lunes: string;
  mucamas: readonly Mucama[];
  refuerzosSemana: readonly DiaRefuerzo[];
  turnosCargados: number;
  onClose: () => void;
  onGuardar: (s: SemanaGenerada) => Promise<string | null>;
}) {
  const uid = useId();
  const dias = useMemo(() => diasDeSemana(lunes), [lunes]);
  const activas = useMemo(() => mucamas.filter((m) => m.activa), [mucamas]);
  const grupos = useMemo(() => porPlantel(activas), [activas]);
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [diasRef, setDiasRef] = useState<Set<number>>(new Set([4, 5]));
  const [turnoRef, setTurnoRef] = useState<TurnoOperativo>('NOCHE');
  const [cupos, setCupos] = useState(1);
  const [previa, setPrevia] = useState<TurnoAsignado[] | null>(null);
  const [errorPrevia, setErrorPrevia] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Al abrir: todas las activas elegidas, refuerzos de la semana (o viernes y sábado) y la semana anterior para rotar.
  useEffect(() => {
    if (!abierto) return;
    setElegidas(new Set(activas.map((m) => m.id)));
    const conRef = refuerzosSemana.filter((r) => dias.includes(r.fecha));
    setDiasRef(new Set(conRef.length ? conRef.map((r) => dias.indexOf(r.fecha)) : [4, 5]));
    setTurnoRef(conRef[0]?.turno ?? 'NOCHE');
    setCupos(conRef[0]?.cupos ?? 1);
    setError(null);
    setPrevia(null);
    setErrorPrevia(null);
    let vivo = true;
    const previos = diasDeSemana(sumarDias(lunes, -7));
    void fetchTurnos(previos[0]!, previos[6]!).then((res) => {
      if (!vivo) return;
      if (res.error !== null) {
        setErrorPrevia(res.error);
        setPrevia([]);
      } else setPrevia(res.data);
    });
    return () => {
      vivo = false;
    };
    // Solo al abrir o cambiar de semana: no pisar lo que la usuaria va eligiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, lunes]);

  const resultado = useMemo(
    () =>
      generarSemana({
        lunes,
        fijas: grupos.FIJO.filter((m) => elegidas.has(m.id)),
        refuerzos: grupos.REFUERZO.filter((m) => elegidas.has(m.id)),
        diasRefuerzo: [...diasRef].sort().map((i) => ({ fecha: dias[i]!, turno: turnoRef, cupos })),
        previa: previa ?? [],
      }),
    [lunes, grupos, elegidas, diasRef, dias, turnoRef, cupos, previa],
  );
  const mapa = useMemo(() => mapaTurnos(resultado.turnos), [resultado]);
  const enGrilla = activas.filter((m) => elegidas.has(m.id));

  const alternar = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };

  async function guardar() {
    setGuardando(true);
    setError(null);
    const err = await onGuardar(resultado);
    setGuardando(false);
    if (err) setError(err);
  }

  const sinFijas = !grupos.FIJO.some((m) => elegidas.has(m.id));

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo={`Generar semana · ${etiquetaSemana(lunes)}`} bloqueado={guardando} ancho="2xl">
      <div className="space-y-5">
        <p className="text-sm text-slate-600">
          Elegí quién trabaja y se arma Lunes a Domingo como el cuadro: un titular por turno (rotan respecto de la semana anterior), un franco
          escalonado entre lunes y jueves, la franquera cubre esos francos y los refuerzos. Después podés tocar cualquier casillero.
        </p>

        {(['FIJO', 'REFUERZO'] as const).map((p) =>
          grupos[p].length ? (
            <fieldset key={p}>
              <legend className="label">
                {PLANTEL_LABEL[p]} {p === 'FIJO' ? '(trabajan esta semana)' : '(disponibles para refuerzo)'}
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {grupos[p].map((m) => (
                  <label key={m.id} className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3 text-slate-800">
                    <input
                      type="checkbox"
                      checked={elegidas.has(m.id)}
                      onChange={() => setElegidas((s) => alternar(s, m.id))}
                      className="h-5 w-5 rounded border-slate-300 text-teal-700"
                    />
                    <span className="font-medium">{m.nombre}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null,
        )}

        <fieldset>
          <legend className="label">Días con refuerzo</legend>
          <div className="grid grid-cols-7 gap-1">
            {dias.map((f, i) => {
              const on = diasRef.has(i);
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${DIAS_LARGOS[i]}: ${on ? 'con refuerzo' : 'sin refuerzo'}`}
                  onClick={() => setDiasRef((s) => alternar(s, i))}
                  className={`h-12 rounded-xl border text-sm font-semibold transition ${
                    on ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200/80 bg-white text-slate-500'
                  }`}
                >
                  {DIAS_CORTOS[i]}
                </button>
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-tref`} className="label">
                Turno del refuerzo
              </label>
              <select id={`${uid}-tref`} value={turnoRef} onChange={(e) => setTurnoRef(e.target.value as TurnoOperativo)} className="input">
                {TURNOS_OPERATIVOS.map((t) => (
                  <option key={t} value={t}>
                    {TURNO_CORTO[t]} ({TURNO_HORARIO[t]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${uid}-cupos`} className="label">
                Personas de refuerzo por día
              </label>
              <select id={`${uid}-cupos`} value={cupos} onChange={(e) => setCupos(Number(e.target.value))} className="input">
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </fieldset>

        <section aria-label="Vista previa" className="rounded-xl border border-slate-200/80 bg-white p-3">
          <p className="mb-2 text-sm font-semibold text-slate-700">Vista previa</p>
          {previa === null ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Leyendo la semana anterior para rotar…
            </p>
          ) : sinFijas ? (
            <p className="text-sm text-slate-500">Elegí al menos una mucama del plantel fijo.</p>
          ) : (
            <>
              <ul className="mb-3 space-y-1 text-sm text-slate-700">
                {resultado.puestos.map((p) => (
                  <li key={p.mucama.id}>
                    <span className="font-semibold">{p.mucama.nombre}</span>: {PUESTO_LABEL(p.puesto)}
                    {p.franco !== null && <span className="text-slate-500"> · franco el {DIAS_LARGOS[p.franco]!.toLowerCase()}</span>}
                  </li>
                ))}
              </ul>
              <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs">
                <thead>
                  <tr>
                    <th className="w-[5.5rem]" aria-hidden />
                    {dias.map((f, i) => (
                      <th key={f} scope="col" className="py-1 font-semibold text-slate-500">
                        {DIAS_INICIAL[i]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {enGrilla.map((m) => (
                    <tr key={m.id}>
                      <th scope="row" className="truncate pr-1 text-left font-medium text-slate-700">
                        {m.nombre}
                      </th>
                      {dias.map((f, i) => {
                        const t = mapa.get(claveTurno(m.id, f));
                        const c = t?.turno ?? 'LIBRE';
                        return (
                          <td
                            key={f}
                            className={`h-7 rounded-md border font-semibold ${TURNO_CLASES[c]} ${t?.refuerzo ? 'ring-2 ring-inset ring-teal-500/70' : ''}`}
                            title={`${DIAS_LARGOS[i]}: ${TURNO_LABEL[c]}${t?.refuerzo ? ' (refuerzo)' : ''}`}
                          >
                            <span aria-hidden>{TURNO_INICIAL[c]}</span>
                            <span className="sr-only">
                              {TURNO_LABEL[c]}
                              {t?.refuerzo ? ' refuerzo' : ''}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">M Mañana · T Tarde · TN Tarde-noche · N Noche · F Franco · recuadro verde = refuerzo</p>
            </>
          )}
          {errorPrevia && <p className="mt-2 text-xs text-slate-500">No se pudo leer la semana anterior: se arma sin rotación.</p>}
        </section>

        {resultado.avisos.length > 0 && !sinFijas && (
          <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" aria-label="Avisos">
            {resultado.avisos.map((a) => (
              <li key={a} className="flex gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {a}
              </li>
            ))}
          </ul>
        )}

        {turnosCargados > 0 && (
          <p className="rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            Esta semana ya tiene {turnosCargados} {turnosCargados === 1 ? 'casillero cargado' : 'casilleros cargados'}: al generar se reemplaza toda la semana
            (incluidas ausencias y reemplazos).
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={onClose} disabled={guardando} className="btn-secondary order-last sm:order-first">
            Cancelar
          </button>
          <button type="button" onClick={() => void guardar()} disabled={guardando || sinFijas || previa === null} className="btn-primary">
            {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Wand className="h-5 w-5" aria-hidden />}
            {turnosCargados > 0 ? 'Generar y reemplazar' : 'Generar semana'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
