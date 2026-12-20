import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

/**
 * Identidad de GEA Suites (módulo interno del hotel), distinta de RolHer.
 * Paleta: smoked beige (placa), grafito (trazo) y neon pink #FF3385 (acento).
 * El rosa se usa solo como acento gráfico, nunca para texto (no llega a contraste AA sobre beige).
 */
export const GEA = {
  beige: '#E9E1D6',
  beigeOscuro: '#D8CDBE',
  grafito: '#2D2C2A',
  rosa: '#FF3385',
} as const;

/** Isotipo: una "G" de trazo grafito sobre placa beige, con el travesaño en rosa neón. */
export function GeaIsotipo({ className = 'h-9 w-9', titulo }: { className?: string; titulo?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo}>
      <rect width="40" height="40" rx="10" fill={GEA.beige} />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" fill="none" stroke={GEA.beigeOscuro} />
      <path d="M28.2 14.3A10 10 0 1 0 30 20" fill="none" stroke={GEA.grafito} strokeWidth="3.6" strokeLinecap="round" />
      <path d="M30 20h-8" stroke={GEA.rosa} strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Ícono para el menú ("Hotel"): misma G sin placa. El trazo toma el color del texto del menú
 * (activo / inactivo) y el travesaño queda siempre en rosa, para reconocerlo de un vistazo.
 */
export function GeaIcono({ className = 'h-5 w-5', strokeWidth = 2 }: { className?: string; strokeWidth?: number | string }) {
  const grueso = Number(strokeWidth) * 1.25;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M18.4 7.7A8 8 0 1 0 20 12" fill="none" stroke="currentColor" strokeWidth={grueso} strokeLinecap="round" />
      <path d="M20 12h-6.5" stroke={GEA.rosa} strokeWidth={grueso} strokeLinecap="round" />
    </svg>
  );
}

/** Isotipo + "GEA Suites" + bajada. Para el encabezado general cuando se está en /hotel-interno. */
export function GeaMarca() {
  return (
    <span className="flex items-center gap-2.5">
      <GeaIsotipo className="h-9 w-9" />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-bold tracking-[0.06em] text-[#2D2C2A]">
          GEA <span className="font-medium tracking-[0.02em]">Suites</span>
        </span>
        <span className="mt-1 whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.04em] text-stone-500 sm:text-[10.5px] sm:tracking-[0.08em]">
          Sistema interno
        </span>
      </span>
    </span>
  );
}

/** Encabezado de la página /hotel-interno: placa beige con el isotipo grande y filete rosa. */
export function GeaEncabezado({ subtitulo, accion }: { subtitulo: string; accion?: React.ReactNode }) {
  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl border border-[#D8CDBE] bg-[#F3EEE7] p-4 sm:p-5">
      <span className="absolute inset-y-0 left-0 w-1.5 bg-[#FF3385]" aria-hidden />
      <div className="flex flex-col gap-3 pl-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <GeaIsotipo className="h-12 w-12 shrink-0 drop-shadow-sm sm:h-14 sm:w-14" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-[0.04em] text-[#2D2C2A]">
              GEA <span className="font-medium tracking-normal">Suites</span>
              <span className="ml-2 align-middle text-xs font-semibold uppercase tracking-[0.12em] text-stone-600">Interno</span>
            </h1>
            <p className="mt-1 text-sm text-stone-600">{subtitulo}</p>
          </div>
        </div>
        {accion && <div className="shrink-0">{accion}</div>}
      </div>
    </div>
  );
}

/** Acceso rápido en el Dashboard: solo se muestra a quien tiene rol hotel_admin. */
export function GeaAccesoRapido() {
  return (
    <Link
      href="/hotel-interno"
      className="group relative mb-5 flex min-h-[64px] items-center gap-3 overflow-hidden rounded-2xl border border-[#D8CDBE] bg-[#F3EEE7] p-3 pl-4 transition hover:bg-[#EFE8DF] print:hidden"
    >
      <span className="absolute inset-y-0 left-0 w-1.5 bg-[#FF3385]" aria-hidden />
      <GeaIsotipo className="h-11 w-11 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-[#2D2C2A]">Entrar a GEA Suites · Interno</span>
        <span className="block text-sm text-stone-600">Caja diaria y turnos de mucamas</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-[#2D2C2A] transition group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
