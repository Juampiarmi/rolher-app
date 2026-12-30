'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { declararEnRolHer } from '@/lib/hotelData';
import { categoriaOficialSugerida, descripcionSugerida, TURNO_RECEPCION_LABEL, type MovimientoInterno } from '@/lib/hotel';
import { formatMoneda } from '@/lib/format';
import { etiquetaDiaLarga } from '@/lib/almanaque';
import { useCategorias } from '@/lib/useCategorias';
import { MEDIO_PAGO_LABEL } from '@/lib/types';

const titulo = (m: MovimientoInterno) => (m.turno_recepcion ? `Turno ${TURNO_RECEPCION_LABEL[m.turno_recepcion].toLowerCase()}` : m.categoria);

/**
 * Declara en RolHer los movimientos privados de un día, con resumen y confirmación.
 * Cada fila usa el mismo puente que "Declarar en RolHer" (una transacción por fila): si una falla,
 * las demás quedan declaradas y la que falló sigue Privada para reintentar.
 */
export function DeclararDiaSheet({
  fecha,
  movs,
  onClose,
  onDeclarado,
}: {
  fecha: string | null;
  /** Privados del día, en el orden en que se muestran. */
  movs: readonly MovimientoInterno[];
  onClose: () => void;
  onDeclarado: (declarados: MovimientoInterno[], fallidos: number) => void;
}) {
  const { activas } = useCategorias();
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null);
  const [errores, setErrores] = useState<{ mov: MovimientoInterno; error: string }[]>([]);

  useEffect(() => {
    if (!fecha) return;
    setElegidos(new Set(movs.map((m) => m.id)));
    setProgreso(null);
    setErrores([]);
    // Solo al abrir: si la lista cambia mientras está abierta (se declaró algo) no se re-marca todo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  const seleccion = useMemo(() => movs.filter((m) => elegidos.has(m.id)), [movs, elegidos]);
  const ingresos = seleccion.filter((m) => m.tipo === 'INGRESO').reduce((a, m) => a + m.monto, 0);
  const egresos = seleccion.filter((m) => m.tipo === 'EGRESO').reduce((a, m) => a + m.monto, 0);
  const enviando = progreso !== null && progreso.hechos < progreso.total;

  const alternar = (id: string) =>
    setElegidos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function declarar() {
    if (!seleccion.length || enviando) return;
    const ok: MovimientoInterno[] = [];
    const fallas: { mov: MovimientoInterno; error: string }[] = [];
    setErrores([]);
    setProgreso({ hechos: 0, total: seleccion.length });
    for (const [i, m] of seleccion.entries()) {
      const res = await declararEnRolHer(m.id, {
        categoria: categoriaOficialSugerida(m.categoria, m.tipo, activas[m.tipo]),
        monto: m.monto,
        descripcion: descripcionSugerida(m) || null,
      });
      if (res.error !== null) fallas.push({ mov: m, error: res.error });
      else ok.push(res.data);
      setProgreso({ hechos: i + 1, total: seleccion.length });
    }
    onDeclarado(ok, fallas.length);
    if (fallas.length) {
      setErrores(fallas);
      setElegidos(new Set(fallas.map((f) => f.mov.id)));
      setProgreso(null);
    } else onClose();
  }

  return (
    <Sheet abierto={Boolean(fecha)} onClose={onClose} titulo="Declarar día completo" bloqueado={enviando}>
      {fecha && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-gea-borde bg-gea-lino p-4">
            <p className="text-sm font-medium first-letter:uppercase text-stone-600">{etiquetaDiaLarga(fecha)}</p>
            <dl className="mt-2 grid grid-cols-3 gap-2">
              <div className="min-w-0">
                <dt className="text-xs text-stone-500">Movimientos</dt>
                <dd className="font-semibold tabular-nums text-gea-grafito">{seleccion.length}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-stone-500">Ingresos</dt>
                <dd className="truncate font-semibold tabular-nums text-emerald-700">{formatMoneda(ingresos)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-stone-500">Egresos</dt>
                <dd className="truncate font-semibold tabular-nums text-orange-700">{formatMoneda(egresos)}</dd>
              </div>
            </dl>
          </div>

          <p className="text-sm text-slate-600">
            Cada movimiento marcado se crea en <b className="font-semibold text-slate-900">RolHer · unidad HOTEL</b> con la categoría oficial sugerida y su
            monto. Si querés ajustar alguno, destildalo y declaralo aparte.
          </p>

          <fieldset>
            <legend className="sr-only">Movimientos a declarar</legend>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
              {movs.map((m) => {
                const on = elegidos.has(m.id);
                const fallo = errores.find((e) => e.mov.id === m.id);
                return (
                  <li key={m.id}>
                    <label className={`flex min-h-[56px] cursor-pointer items-center gap-3 px-3.5 py-2.5 ${on ? '' : 'opacity-60'}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={enviando}
                        onChange={() => alternar(m.id)}
                        className="h-5 w-5 shrink-0 accent-teal-700"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-slate-900">
                          {titulo(m)} · {MEDIO_PAGO_LABEL[m.medio_pago]}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {m.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'} → {categoriaOficialSugerida(m.categoria, m.tipo, activas[m.tipo])}
                        </span>
                        {fallo && <span className="block text-xs text-rose-700">{fallo.error}</span>}
                      </span>
                      <span className={`shrink-0 font-semibold tabular-nums ${m.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-orange-700'}`}>
                        {m.tipo === 'INGRESO' ? '+' : '−'}
                        {formatMoneda(m.monto)}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>

          {errores.length > 0 && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {errores.length === 1 ? 'Un movimiento no se pudo declarar' : `${errores.length} movimientos no se pudieron declarar`}; siguen Privados. Los demás
              ya quedaron declarados. Podés reintentar.
            </p>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={onClose} disabled={enviando} className="btn-secondary order-last sm:order-first">
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void declarar()}
              disabled={!seleccion.length || enviando}
              className="btn bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500"
            >
              {enviando ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Declarando {progreso.hechos + 1} de {progreso.total}…
                </>
              ) : errores.length ? (
                <>
                  <Send className="h-5 w-5" aria-hidden /> Reintentar {seleccion.length}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-5 w-5" aria-hidden /> Declarar {seleccion.length} {seleccion.length === 1 ? 'movimiento' : 'movimientos'}
                </>
              )}
            </button>
          </div>
          <p className="sr-only" aria-live="polite">
            {progreso ? `Declarados ${progreso.hechos} de ${progreso.total}` : ''}
          </p>
        </div>
      )}
    </Sheet>
  );
}
