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
}

/** Hoja inferior en celulares y modal centrado desde `sm`. Escape, bloqueo de scroll y foco inicial. */
export function Sheet({ abierto, onClose, titulo, children, bloqueado = false }: Props) {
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
        className="absolute inset-0 animate-[fade_150ms_ease-out] bg-slate-900/40 backdrop-blur-[2px]"
        onClick={() => !bloqueado && onClose()}
      />
      <div
        ref={panel}
        tabIndex={-1}
        className="relative flex max-h-[92dvh] w-full max-w-xl animate-[subir_200ms_ease-out] flex-col rounded-t-2xl border border-slate-200/80 bg-white shadow-xl outline-none sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="truncate text-lg font-semibold">{titulo}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={bloqueado}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40"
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
