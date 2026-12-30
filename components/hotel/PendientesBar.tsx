'use client';

import { useId, useState } from 'react';
import { Check, ChevronDown, NotebookPen } from 'lucide-react';
import { TURNO_RECEPCION_LABEL, type Novedad } from '@/lib/hotel';
import { formatFecha } from '@/lib/format';
import { Desplegable } from '@/components/hotel/GeaUi';

/**
 * Mini pizarrón de pendientes de recepción. Con 0 pendientes no se renderiza.
 * "Resuelta ✓" tacha la nota con una transición y la saca de la lista (sin recargar).
 */
export function PendientesBar({
  pendientes,
  onResolver,
}: {
  pendientes: readonly Novedad[];
  /** Marca resuelta en la base; devuelve el error o null. */
  onResolver: (n: Novedad) => Promise<string | null>;
}) {
  const uid = useId();
  const [abierto, setAbierto] = useState(false);
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  if (!pendientes.length) return null;
  const n = pendientes.length;

  async function resolver(p: Novedad) {
    if (saliendo.has(p.id)) return;
    setError(null);
    setSaliendo((s) => new Set(s).add(p.id));
    const err = await onResolver(p);
    if (err) {
      setError(err);
      setSaliendo((s) => {
        const x = new Set(s);
        x.delete(p.id);
        return x;
      });
    }
  }

  return (
    <section aria-label="Pendientes de recepción" className="overflow-hidden rounded-2xl border border-gea-borde bg-gea-lino/90 shadow-sm backdrop-blur">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls={`${uid}-lista`}
        className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-gea-grafito transition hover:bg-gea-beige/60"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gea-rosa opacity-40 motion-reduce:hidden" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gea-rosa" />
        </span>
        <span className="min-w-0 flex-1 truncate">
          <b className="font-semibold tabular-nums">
            {n} {n === 1 ? 'pendiente' : 'pendientes'} de recepción
          </b>
          <span className="text-stone-500"> · {abierto ? 'Ocultar' : 'Ver'}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-500 transition ${abierto ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      <Desplegable abierto={abierto} id={`${uid}-lista`}>
        <div className="border-t border-gea-borde/80">
          <ul className="divide-y divide-gea-borde/60">
            {pendientes.map((p) => {
              const fuera = saliendo.has(p.id);
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-3 px-3.5 py-2.5 transition-all duration-500 ${fuera ? 'bg-emerald-50/40' : 'opacity-100'}`}
                >
                  <NotebookPen className="h-4 w-4 shrink-0 text-stone-400" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className={`break-words text-sm text-gea-grafito decoration-stone-500 transition-all duration-500 ${fuera ? 'line-through opacity-50' : ''}`}>{p.texto}</p>
                    <p className="text-xs text-stone-500">
                      {formatFecha(p.fecha)} · {TURNO_RECEPCION_LABEL[p.turno_recepcion]}
                      {p.recepcionista ? ` · ${p.recepcionista}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void resolver(p)}
                    disabled={fuera}
                    aria-label={`Marcar resuelta: ${p.texto}`}
                    className={`inline-flex h-11 shrink-0 items-center gap-1 rounded-full border px-3.5 text-sm font-semibold transition duration-200 active:scale-[0.96] ${
                      fuera
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-gea-borde bg-white text-gea-grafito hover:border-gea-grafito disabled:opacity-60'
                    }`}
                  >
                    Resuelta{' '}
                    <Check key={fuera ? 'ok' : 'no'} className={`h-4 w-4 ${fuera ? 'animate-[tilde-ok_.35s_ease-out]' : ''}`} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          {error && (
            <p role="alert" className="border-t border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
        </div>
      </Desplegable>
    </section>
  );
}
