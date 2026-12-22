'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, X, type LucideIcon } from 'lucide-react';
import { GEA_VIDRIO } from '@/components/hotel/GeaMarca';

/** Tarjeta de vidrio esmerilado de GEA (reemplaza a Card dentro del módulo). */
export function Vidrio({ className = '', children, as: Tag = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'section' }) {
  return <Tag className={`${GEA_VIDRIO} ${className}`}>{children}</Tag>;
}

/**
 * Contenido que se expande / contrae con una transición de altura (CSS grid 0fr → 1fr).
 * Cerrado queda `inert` (no se puede tabular ni leer) y, al terminar de abrir, deja de recortar
 * sombras y anillos de foco. Respeta "reducir movimiento" (regla global de globals.css).
 */
export function Desplegable({ abierto, id, children, className = '' }: { abierto: boolean; id?: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [recortar, setRecortar] = useState(!abierto);
  useEffect(() => {
    ref.current?.toggleAttribute('inert', !abierto);
    if (!abierto) setRecortar(true);
  }, [abierto]);
  return (
    <div
      id={id}
      ref={ref}
      aria-hidden={!abierto}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && abierto) setRecortar(false);
      }}
      className={`grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-out ${abierto ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'} ${className}`}
    >
      <div className={`min-h-0 min-w-0 ${recortar || !abierto ? 'overflow-hidden' : ''}`}>{children}</div>
    </div>
  );
}

export type Aviso = { tono: 'ok' | 'error'; texto: string };

/**
 * Aviso flotante (toast) en grafito vidriado: se ve aunque se esté al final de la lista.
 * En el celular va arriba del botón + y de la barra inferior.
 */
export function GeaToast({ aviso, onCerrar }: { aviso: Aviso | null; onCerrar: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(9.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 sm:bottom-6" aria-live="polite">
      {aviso && (
        <div
          key={aviso.texto}
          role={aviso.tono === 'ok' ? 'status' : 'alert'}
          className="pointer-events-auto relative flex w-full max-w-md animate-[gea-toast_.28s_ease-out] items-start gap-2.5 rounded-2xl border border-white/10 bg-[#2D2C2A]/90 py-2 pl-3.5 pr-1 text-sm text-white shadow-2xl backdrop-blur-md"
        >
          {aviso.tono === 'ok' ? (
            <CheckCircle2 className="mt-2.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
          ) : (
            <AlertTriangle className="mt-2.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden />
          )}
          <p className="min-w-0 flex-1 py-2 leading-snug">{aviso.texto}</p>
          <button type="button" onClick={onCerrar} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white" aria-label="Cerrar aviso">
            <X className="h-4 w-4" aria-hidden />
          </button>
          <span className="pointer-events-none absolute inset-x-6 bottom-0 h-px bg-gradient-to-r from-transparent via-[#FF3385]/60 to-transparent" aria-hidden />
        </div>
      )}
    </div>
  );
}

/** Estado vacío cuidado: ícono discreto, título, ayuda y acciones rápidas. */
export function EstadoVacio({ icono: Icono, titulo, texto, children }: { icono: LucideIcon; titulo: string; texto?: string; children?: ReactNode }) {
  return (
    <Vidrio className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#F3EEE7] text-stone-500 ring-1 ring-inset ring-[#D8CDBE]">
        <Icono className="h-6 w-6" aria-hidden />
      </span>
      <p className="max-w-sm break-words font-semibold text-slate-900">{titulo}</p>
      {texto && <p className="mt-1 max-w-sm text-sm text-slate-500">{texto}</p>}
      {children && <div className="mt-5 flex w-full max-w-sm flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row sm:justify-center">{children}</div>}
    </Vidrio>
  );
}
