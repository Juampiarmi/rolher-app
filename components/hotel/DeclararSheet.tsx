'use client';

import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { Field } from '@/components/ui';
import { declararEnRolHer } from '@/lib/hotelData';
import { categoriaOficialSugerida, descripcionSugerida, TURNO_RECEPCION_LABEL, type MovimientoInterno } from '@/lib/hotel';
import { formatFecha, formatMoneda } from '@/lib/format';
import { useCategorias } from '@/lib/useCategorias';
import { MEDIO_PAGO_LABEL } from '@/lib/types';
import { MONTO_MAXIMO, parseMonto } from '@/lib/validation';

/**
 * Confirmación rápida del puente: crea el movimiento oficial en RolHer (unidad HOTEL).
 * Permite ajustar categoría oficial, monto y descripción antes de declarar.
 */
export function DeclararSheet({
  mov,
  onClose,
  onDeclarado,
}: {
  mov: MovimientoInterno | null;
  onClose: () => void;
  onDeclarado: (m: MovimientoInterno) => void;
}) {
  const uid = useId();
  const { activas } = useCategorias();
  const oficiales = useMemo(() => (mov ? activas[mov.tipo] : []), [mov, activas]);
  const [categoria, setCategoria] = useState('');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mov) return;
    setMonto(String(mov.monto).replace('.', ','));
    setDescripcion(descripcionSugerida(mov));
    setError(null);
  }, [mov]);

  // La categoría sugerida se recalcula cuando llegan las categorías oficiales de Supabase.
  useEffect(() => {
    if (mov) setCategoria(categoriaOficialSugerida(mov.categoria, mov.tipo, oficiales));
  }, [mov, oficiales]);

  const montoNum = parseMonto(monto);
  const errorMonto =
    montoNum === null ? 'Ingresá un monto válido.' : montoNum <= 0 ? 'Debe ser mayor a 0.' : montoNum > MONTO_MAXIMO ? 'Monto demasiado grande.' : null;
  const errorDesc = descripcion.trim().length > 280 ? 'Máximo 280 caracteres.' : null;
  const valido = !errorMonto && !errorDesc && Boolean(categoria);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!mov || !valido || enviando || montoNum === null) return;
    setEnviando(true);
    setError(null);
    const res = await declararEnRolHer(mov.id, { categoria, monto: montoNum, descripcion: descripcion.trim() || null });
    setEnviando(false);
    if (res.error !== null) return setError(res.error);
    onDeclarado(res.data);
    onClose();
  }

  return (
    <Sheet abierto={Boolean(mov)} onClose={onClose} titulo="Declarar en RolHer" bloqueado={enviando}>
      {mov && (
        <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
            <p className="text-sm text-slate-500">
              {formatFecha(mov.fecha)} · {mov.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'} · {MEDIO_PAGO_LABEL[mov.medio_pago]}
            </p>
            <p className="mt-0.5 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-semibold text-slate-900">
                {mov.turno_recepcion ? `Cierre turno ${TURNO_RECEPCION_LABEL[mov.turno_recepcion].toLowerCase()}` : mov.categoria}
              </span>
              <span className={`shrink-0 font-semibold tabular-nums ${mov.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-orange-700'}`}>
                {formatMoneda(mov.monto)}
              </span>
            </p>
          </div>

          <p className="text-sm text-slate-600">
            Se crea un movimiento oficial en <b className="font-semibold text-slate-900">RolHer · unidad HOTEL</b> que verá todo el
            equipo. Esta fila queda marcada <b className="font-semibold">Declarado ✓</b> y ya no se puede declarar dos veces.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Categoría oficial" htmlFor={`${uid}-cat`} hint="Categorías de RolHer" required>
              <select id={`${uid}-cat`} value={categoria} onChange={(e) => setCategoria(e.target.value)} className="input">
                {oficiales.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Monto a declarar" htmlFor={`${uid}-monto`} error={errorMonto ?? undefined} required>
              <input
                id={`${uid}-monto`}
                inputMode="decimal"
                autoComplete="off"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                className={`input tabular-nums ${errorMonto ? 'input-error' : ''}`}
              />
            </Field>
            <Field label="Descripción" htmlFor={`${uid}-desc`} error={errorDesc ?? undefined} className="sm:col-span-2">
              <input
                id={`${uid}-desc`}
                maxLength={280}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Opcional"
                className="input"
              />
            </Field>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={onClose} disabled={enviando} className="btn-secondary order-last sm:order-first">
              Cancelar
            </button>
            <button type="submit" disabled={!valido || enviando} className="btn bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500">
              {enviando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
              Declarar {montoNum && montoNum > 0 ? formatMoneda(montoNum) : ''}
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
