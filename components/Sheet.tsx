'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface Props {
  abierto: boolean;
  onClose: () => void;
  titulo: string;
  children: ReactNode;
  /** Deshabilita el cierre (ej. mientras se guarda). */
  bloqueado?: boolean;
  /** Ancho máximo en escritorio. */
  ancho?: 'xl' | '2xl';
}

/** Hoja inferior en celulares y modal centrado desde `sm`. Escape, bloqueo de scroll y foco inicial. */
export function Sheet({ abierto, onClose, titulo, children, bloqueado = false, ancho = 'xl' }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onClose);
  cerrar.current = onClose;
  const bloq = useRef(bloqueado);
  bloq.current = bloqueado;

  useEffect(() => {
    if (!abierto) return;
    const anterior = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !bloq.current) cerrar.current();
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => panel.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      anterior?.focus?.();
    };
  }, [abierto]);

  if (!abierto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={titulo}>
      <button
        type="button"
        aria-label="Cerrar"
        tabIndex={-1}
        className="absolute inset-0 animate-[fade_150ms_ease-out] bg-slate-900/35 backdrop-blur-sm"
        onClick={() => !bloqueado && onClose()}
      />
      <div
        ref={panel}
        tabIndex={-1}
        className={`glass-panel relative flex max-h-[92dvh] w-full ${
          ancho === '2xl' ? 'max-w-2xl' : 'max-w-xl'
        } animate-[subir_200ms_ease-out] flex-col rounded-t-2xl outline-none sm:rounded-2xl`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 px-4 py-3 sm:px-6">
          <span className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-slate-300 sm:hidden" aria-hidden />
          <h2 className="truncate text-lg font-semibold">{titulo}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={bloqueado}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="safe-bottom min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>
      </div>
    </div>
  );
}
