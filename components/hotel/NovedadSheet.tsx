'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Save, Trash2 } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { NovedadCampos } from '@/components/hotel/NovedadCampos';
import { guardarNovedad } from '@/lib/hotelData';
import { novedadActiva, TURNO_RECEPCION_LABEL, type Novedad, type TurnoRecepcion } from '@/lib/hotel';
import { etiquetaDiaLarga } from '@/lib/almanaque';

export interface CierreRef {
  fecha: string;
  turno: TurnoRecepcion;
  recepcionista: string | null;
}

/** Agregar, editar o quitar la novedad de un cierre desde su tarjeta. */
export function NovedadSheet({
  cierre,
  novedad,
  aviso,
  onClose,
  onGuardada,
}: {
  cierre: CierreRef | null;
  novedad: Novedad | null;
  aviso: string | null;
  onClose: () => void;
  onGuardada: (r: { nov: Novedad | null; borrada?: string }) => void;
}) {
  const [texto, setTexto] = useState('');
  const [pendiente, setPendiente] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cierre) return;
    setTexto(novedad?.texto ?? '');
    setPendiente(novedad ? novedadActiva(novedad) : false);
    setError(null);
  }, [cierre, novedad]);

  async function guardar(vaciar = false) {
    if (!cierre || guardando) return;
    setGuardando(true);
    setError(null);
    const res = await guardarNovedad(
      { fecha: cierre.fecha, turno_recepcion: cierre.turno, recepcionista: cierre.recepcionista, texto: vaciar ? '' : texto, pendiente },
      novedad?.id,
    );
    setGuardando(false);
    if (res.error !== null) return setError(res.error);
    onGuardada({ nov: res.data, borrada: res.data ? undefined : novedad?.id });
    onClose();
  }

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void guardar();
  };

  return (
    <Sheet abierto={Boolean(cierre)} onClose={onClose} titulo={novedad ? 'Novedad del turno' : 'Agregar novedad'} bloqueado={guardando}>
      {cierre && (
        <form onSubmit={enviar} noValidate className="space-y-4">
          <p className="text-sm text-slate-500">
            <span className="first-letter:uppercase">{etiquetaDiaLarga(cierre.fecha)}</span> · Turno {TURNO_RECEPCION_LABEL[cierre.turno].toLowerCase()}
            {cierre.recepcionista ? ` · ${cierre.recepcionista}` : ''}
          </p>
          <NovedadCampos texto={texto} pendiente={pendiente} onTexto={setTexto} onPendiente={setPendiente} aviso={aviso} autoFocus={!novedad} />
          {novedad?.resuelta_at && (
            <p className="text-xs text-slate-500">Estaba marcada como resuelta. Si la volvés a dejar como pendiente, aparece otra vez arriba de la caja.</p>
          )}
          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              {error}
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {novedad ? (
              <button type="button" onClick={() => void guardar(true)} disabled={guardando || Boolean(aviso)} className="btn-secondary order-last text-rose-700 sm:order-first">
                <Trash2 className="h-5 w-5" aria-hidden /> Quitar novedad
              </button>
            ) : (
              <button type="button" onClick={onClose} disabled={guardando} className="btn-secondary order-last sm:order-first">
                Cancelar
              </button>
            )}
            <button type="submit" disabled={guardando || Boolean(aviso) || !texto.trim()} className="btn-primary">
              {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Save className="h-5 w-5" aria-hidden />}
              Guardar novedad
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
