'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, History, Loader2, Pencil, Trash2 } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { UnidadBadge } from '@/components/UnidadBadge';
import { MovimientoFormulario } from '@/components/movimientos/MovimientoFormulario';
import { deleteMovimiento, updateMovimiento } from '@/lib/data';
import { formatFecha, formatFechaHora, formatMoneda } from '@/lib/format';
import { MEDIO_PAGO_LABEL, type Cuota, type Movimiento, type Vehiculo } from '@/lib/types';
import { formDesdeMovimiento } from '@/lib/validation';
import { PatenteMercosur } from '@/components/PatenteMercosur';

type Modo = 'ver' | 'editar' | 'eliminar';

interface Props {
  movimiento: Movimiento | null;
  /** Cuotas de ESTE movimiento (para avisos de integridad). */
  cuotas: Cuota[];
  vehiculos: Vehiculo[];
  onClose: () => void;
  /** Se llama tras editar o eliminar con éxito, para recargar los datos. */
  onCambio: (mensaje: string) => void;
}

function Fila({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-sm text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-medium text-slate-900">{children}</dd>
    </div>
  );
}

export function MovimientoDetalle({ movimiento: m, cuotas, vehiculos, onClose, onCambio }: Props) {
  const [modo, setModo] = useState<Modo>('ver');
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setModo('ver');
    setError(null);
  }, [m?.id]);

  const cobradas = useMemo(() => cuotas.filter((c) => c.estado === 'COBRADA'), [cuotas]);
  const montoCobrado = cobradas.reduce((s, c) => s + c.monto, 0);
  const patente = m?.vehiculo_id ? vehiculos.find((v) => v.id === m.vehiculo_id)?.patente : null;

  if (!m) return null;
  const ingreso = m.tipo === 'INGRESO';

  async function eliminar() {
    if (!m) return;
    setEliminando(true);
    setError(null);
    const res = await deleteMovimiento(m.id);
    setEliminando(false);
    if (res.error !== null) {
      setError(res.error);
      return;
    }
    onCambio(`Movimiento eliminado: ${m.categoria} por ${formatMoneda(m.monto)}.`);
  }

  const titulo = modo === 'editar' ? 'Editar movimiento' : modo === 'eliminar' ? 'Eliminar movimiento' : 'Detalle del movimiento';

  return (
    <Sheet abierto onClose={onClose} titulo={titulo} bloqueado={eliminando}>
      {modo === 'editar' ? (
        <MovimientoFormulario
          inicial={formDesdeMovimiento(m)}
          vehiculos={vehiculos}
          idPrefix="editar-"
          textoGuardar="Guardar cambios"
          requiereCambios
          bloquearFinanciero={cobradas.length > 0}
          onCancelar={() => setModo('ver')}
          onGuardar={async (payload) => {
            const res = await updateMovimiento(m.id, payload);
            if (res.error !== null) return res.error;
            onCambio('Cambios guardados.');
            return null;
          }}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-slate-500">{ingreso ? 'Ingreso' : 'Egreso'}</p>
              <p className="truncate text-lg font-semibold text-slate-900">{m.categoria}</p>
            </div>
            <p className={`shrink-0 text-2xl font-semibold tabular-nums ${ingreso ? 'text-teal-700' : 'text-orange-700'}`}>
              {ingreso ? '+' : '−'}
              {formatMoneda(m.monto)}
            </p>
          </div>

          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 px-3.5">
            <Fila label="Unidad">
              <UnidadBadge unidad={m.unidad} sede={m.sede} />
            </Fila>
            <Fila label="Fecha">{formatFecha(m.fecha)}</Fila>
            <Fila label="Medio de pago">
              {MEDIO_PAGO_LABEL[m.medio_pago]}
              {m.cuotas > 1 ? ` · ${m.cuotas} cuotas` : ''}
            </Fila>
            {patente && (
              <Fila label="Patente">
                <PatenteMercosur patente={patente} tamano="sm" />
              </Fila>
            )}
            {m.descripcion && <Fila label="Descripción">{m.descripcion}</Fila>}
            {cuotas.length > 0 && (
              <Fila label="Plan de cuotas">
                <span className="tabular-nums">
                  {cobradas.length}/{cuotas.length} cobradas · {formatMoneda(montoCobrado)}
                </span>
              </Fila>
            )}
          </dl>

          <div className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700">
              <History className="h-3.5 w-3.5" aria-hidden /> Trazabilidad
            </p>
            <p>
              Cargado el {formatFechaHora(m.created_at)}
              {m.creado_por_email ? ` por ${m.creado_por_email}` : ''}
            </p>
            <p>
              {m.updated_at
                ? `Última edición el ${formatFechaHora(m.updated_at)}${m.editado_por_email ? ` por ${m.editado_por_email}` : ''}`
                : 'Sin ediciones'}
            </p>
          </div>

          {modo === 'eliminar' ? (
            <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
              <p className="flex items-start gap-2 text-sm font-medium text-rose-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                ¿Eliminar este movimiento? Esta acción no se puede deshacer (queda registrada en la auditoría).
              </p>
              {cuotas.length > 0 && (
                <p className="text-sm text-rose-800">
                  También se eliminan sus {cuotas.length} cuotas
                  {cobradas.length > 0 ? `, incluidas ${cobradas.length} ya cobradas por ${formatMoneda(montoCobrado)}` : ''}.
                </p>
              )}
              {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setModo('ver')} disabled={eliminando} className="btn-secondary w-full sm:w-auto">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void eliminar()}
                  disabled={eliminando}
                  className="btn w-full bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-300 sm:w-auto"
                >
                  {eliminando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Trash2 className="h-5 w-5" aria-hidden />}
                  Sí, eliminar
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setModo('editar')} className="btn-secondary">
                <Pencil className="h-4 w-4" aria-hidden /> Editar
              </button>
              <button
                type="button"
                onClick={() => setModo('eliminar')}
                className="btn border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden /> Eliminar
              </button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
