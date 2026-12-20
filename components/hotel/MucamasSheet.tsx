'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, Loader2, Pencil, Save, UserPlus } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { Field } from '@/components/ui';
import { guardarMucama } from '@/lib/hotelData';
import {
  DIAS_INICIAL,
  DIAS_LARGOS,
  normalizarNombreMucama,
  OPCIONES_TURNO,
  PLANTEL_LABEL,
  SEMANA_LIBRE,
  TURNO_CLASES,
  TURNO_HORARIO,
  TURNO_INICIAL,
  TURNO_LABEL,
  TURNOS,
  validarNombreMucama,
  type Mucama,
  type Plantel,
  type TurnoCelda,
} from '@/lib/hotelTurnos';

/** Patrón habitual en 7 pastillas (L M M J V S D). */
export function PatronSemana({ semana }: { semana: readonly TurnoCelda[] }) {
  return (
    <span className="flex gap-1" aria-label={semana.map((t, i) => `${DIAS_LARGOS[i]}: ${TURNO_LABEL[t]}`).join(', ')}>
      {semana.map((t, i) => (
        <span key={i} className={`grid h-6 w-6 place-items-center rounded-md border text-[10px] font-semibold ${TURNO_CLASES[t]}`} aria-hidden>
          {t === 'LIBRE' ? DIAS_INICIAL[i] : TURNO_INICIAL[t]}
        </span>
      ))}
    </span>
  );
}

/** Alta, edición (nombre y turnos habituales) y archivo de mucamas. */
export function MucamasSheet({
  abierto,
  mucamas,
  onClose,
  onCambio,
}: {
  abierto: boolean;
  mucamas: readonly Mucama[];
  onClose: () => void;
  onCambio: (m: Mucama) => void;
}) {
  const uid = useId();
  const [editando, setEditando] = useState<Mucama | 'nueva' | null>(null);
  const [nombre, setNombre] = useState('');
  const [semana, setSemana] = useState<TurnoCelda[]>(SEMANA_LIBRE);
  const [plantel, setPlantel] = useState<Plantel>('FIJO');
  const [tocado, setTocado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) {
      setEditando(null);
      setAviso(null);
      setError(null);
    }
  }, [abierto]);

  const abrirForm = (m: Mucama | 'nueva') => {
    setEditando(m);
    setNombre(m === 'nueva' ? '' : m.nombre);
    setSemana(m === 'nueva' ? [...SEMANA_LIBRE] : [...m.semana_habitual]);
    setPlantel(m === 'nueva' ? 'FIJO' : m.plantel);
    setTocado(false);
    setError(null);
    setAviso(null);
  };

  const idPropio = editando && editando !== 'nueva' ? editando.id : undefined;
  const errorNombre = validarNombreMucama(nombre, mucamas, idPropio);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (errorNombre || guardando || !editando) return;
    setGuardando(true);
    setError(null);
    const res = await guardarMucama({ nombre: normalizarNombreMucama(nombre), semana_habitual: semana, plantel }, idPropio);
    setGuardando(false);
    if (res.error !== null) return setError(res.error);
    onCambio(res.data);
    setAviso(editando === 'nueva' ? `${res.data.nombre} agregada.` : 'Cambios guardados.');
    setEditando(null);
  }

  async function archivar(m: Mucama, activa: boolean) {
    setError(null);
    const res = await guardarMucama({ nombre: m.nombre, semana_habitual: m.semana_habitual, plantel: m.plantel, activa }, m.id);
    if (res.error !== null) return setError(res.error);
    onCambio(res.data);
    setAviso(activa ? `${m.nombre} vuelve a la grilla.` : `${m.nombre} archivada: sale de la grilla, sus turnos anteriores se conservan.`);
  }

  const activas = mucamas.filter((m) => m.activa);
  const archivadas = mucamas.filter((m) => !m.activa);

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo="Mucamas" bloqueado={guardando} ancho="2xl">
      {editando ? (
        <form onSubmit={(e) => void guardar(e)} noValidate className="space-y-4">
          <Field label="Nombre" htmlFor={`${uid}-nombre`} error={tocado && errorNombre ? errorNombre : undefined} required>
            <input
              id={`${uid}-nombre`}
              value={nombre}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="words"
              placeholder="Ej. Ana"
              onChange={(e) => setNombre(e.target.value)}
              onBlur={() => setTocado(true)}
              className={`input ${tocado && errorNombre ? 'input-error' : ''}`}
            />
          </Field>
          <fieldset>
            <legend className="label">Plantel</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Plantel">
              {(['FIJO', 'REFUERZO'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={plantel === p}
                  onClick={() => setPlantel(p)}
                  className={`h-12 rounded-xl border text-base font-semibold transition ${
                    plantel === p ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p === 'FIJO' ? 'Plantel fijo' : 'Refuerzo'}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-sm text-slate-500">
              {plantel === 'FIJO' ? 'Entra en la rotación semanal de turnos y francos.' : 'Eventual: se usa para cubrir refuerzos y reemplazos.'}
            </p>
          </fieldset>
          <fieldset>
            <legend className="label">Turnos habituales</legend>
            <p className="-mt-1 mb-3 text-sm text-slate-500">Sirven para rellenar la semana con un toque. Siempre se pueden cambiar día por día.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {DIAS_LARGOS.map((dia, i) => (
                <div key={dia} className="grid grid-cols-[5.5rem_1fr] items-center gap-2">
                  <label htmlFor={`${uid}-d${i}`} className="text-sm font-medium text-slate-700">
                    {dia}
                  </label>
                  <select
                    id={`${uid}-d${i}`}
                    value={semana[i]}
                    onChange={(e) => setSemana((s) => s.map((t, j) => (j === i ? (e.target.value as TurnoCelda) : t)))}
                    className="input"
                  >
                    {OPCIONES_TURNO.map((t) => (
                      <option key={t} value={t}>
                        {t === 'LIBRE' ? 'Libre / sin asignar' : t === 'FRANCO' ? 'Franco' : `${TURNO_LABEL[t]} (${TURNO_HORARIO[t]})`}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              {error}
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => setEditando(null)} disabled={guardando} className="btn-secondary order-last sm:order-first">
              Volver
            </button>
            <button type="submit" disabled={guardando} className="btn-primary">
              {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Save className="h-5 w-5" aria-hidden />}
              {editando === 'nueva' ? 'Agregar mucama' : 'Guardar'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {aviso && (
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
              {aviso}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              {error}
            </p>
          )}
          <button type="button" onClick={() => abrirForm('nueva')} className="btn-primary w-full">
            <UserPlus className="h-5 w-5" aria-hidden /> Agregar mucama
          </button>
          {activas.length === 0 && <p className="py-4 text-center text-sm text-slate-500">Todavía no hay mucamas cargadas.</p>}
          {(['FIJO', 'REFUERZO'] as const).map((p) =>
            activas.some((m) => m.plantel === p) ? (
              <section key={p} aria-label={PLANTEL_LABEL[p]}>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{PLANTEL_LABEL[p]}</p>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                  {activas
                    .filter((m) => m.plantel === p)
                    .map((m) => (
                      <li key={m.id} className="flex items-center gap-2 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-slate-900">{m.nombre}</p>
                          <div className="mt-1">
                            <PatronSemana semana={m.semana_habitual} />
                          </div>
                        </div>
                        <button type="button" onClick={() => abrirForm(m)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label={`Editar ${m.nombre}`}>
                          <Pencil className="h-4 w-4" aria-hidden />
                        </button>
                        <button type="button" onClick={() => void archivar(m, false)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label={`Archivar ${m.nombre}`}>
                          <Archive className="h-4 w-4" aria-hidden />
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ) : null,
          )}
          {archivadas.length > 0 && (
            <details className="rounded-xl border border-slate-200/80 bg-white/60">
              <summary className="flex min-h-[44px] cursor-pointer items-center px-3 text-sm font-medium text-slate-600">
                Archivadas ({archivadas.length})
              </summary>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {archivadas.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 px-3 py-2">
                    <p className="min-w-0 flex-1 truncate text-slate-600">{m.nombre}</p>
                    <button type="button" onClick={() => void archivar(m, true)} className="btn-secondary h-11 px-3 text-sm">
                      <ArchiveRestore className="h-4 w-4" aria-hidden /> Reactivar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-slate-500">
            Referencias:{' '}
            {TURNOS.map((t) => `${TURNO_INICIAL[t]} = ${TURNO_LABEL[t]}`).join(' · ')}
          </p>
        </div>
      )}
    </Sheet>
  );
}
