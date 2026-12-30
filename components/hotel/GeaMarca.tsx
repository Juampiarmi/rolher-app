import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

/**
 * Identidad de GEA Suites (módulo interno del hotel), distinta de RolHer.
 * Paleta: smoked beige (placa), grafito (logo) y neon pink #FF3385 (acento en filetes).
 * El rosa se usa solo como acento gráfico, nunca para texto (no llega a contraste AA sobre beige).
 */
export const GEA = {
  beige: '#E9E1D6',
  beigeOscuro: '#D8CDBE',
  grafito: '#2D2C2A',
  rosa: '#FF3385',
} as const;

/** Vidrio esmerilado de GEA (tarjetas sobre el fondo crema). Sin color de fondo: se suma aparte. */
export const GEA_VIDRIO_BASE =
  'rounded-2xl border border-vidrio/70 shadow-sm backdrop-blur-md transition-[box-shadow,border-color] duration-200 hover:border-vidrio hover:shadow-md';
export const GEA_VIDRIO = `${GEA_VIDRIO_BASE} bg-white/75`;

/*
 * Logo de GEA (vector redibujado del logo original): una "G" circular abierta arriba a la
 * izquierda con el travesaño al medio, una "E" de tres barras y una "A" en arco con pies hacia
 * adentro. Se dibuja en `currentColor` para usarlo sobre fondo claro (grafito) u oscuro (blanco).
 */
const G_ANILLO = 'M9.52 24A24.75 24 0 1 1 7.76 30H15.39A17.25 16.5 0 1 0 18.15 24Z';

function GlifoG() {
  return (
    <>
      <path d={G_ANILLO} />
      <rect x="6" y="30" width="27" height="7" />
    </>
  );
}

/** Logotipo completo "GEA" (relación 3:1). El alto lo define `className` (p. ej. h-5 w-auto). */
export function GeaLogotipo({ className = 'h-5 w-auto', titulo }: { className?: string; titulo?: string }) {
  return (
    <svg viewBox="4 7 157 52" className={className} fill="currentColor" role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo}>
      <GlifoG />
      <path d="M58 9H104L99.5 16H63.5Z" />
      <path d="M62.5 50H100L104.5 57H57.5Z" />
      <path d="M70 27H88Q92.5 27 93.5 25V36.5Q92.5 35 88 35H70Z" />
      <path d="M115.6 51.5Q113.6 45 113.75 34C113.75 27.5 121 19 134.2 13.6C146.5 18 154.4 25 154.4 34Q154.6 45 152.6 51.5" fill="none" stroke="currentColor" strokeWidth="7.5" />
      <path d="M111 30H132Q136.5 30 137.5 28.5V38.5Q136.5 37 132 37H111Z" />
      <rect x="112.5" y="51" width="16" height="6" />
      <rect x="141" y="51" width="15.5" height="6" />
    </svg>
  );
}

/** Isotipo: la "G" del logo en grafito sobre placa smoked beige (favicon, accesos y encabezados). */
export function GeaIsotipo({ className = 'h-9 w-9', titulo }: { className?: string; titulo?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo}>
      <rect width="40" height="40" rx="10" fill={GEA.beige} />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" fill="none" stroke={GEA.beigeOscuro} />
      <svg x="8" y="8" width="24" height="24" viewBox="4.5 6.5 54 54" fill={GEA.grafito}>
        <GlifoG />
      </svg>
    </svg>
  );
}

/** Ícono para el menú ("Hotel"): la "G" del logo, en el color del texto del menú (activo / inactivo). */
export function GeaIcono({ className = 'h-5 w-5' }: { className?: string; strokeWidth?: number | string }) {
  return (
    <svg viewBox="2.5 4.5 58 58" className={className} fill="currentColor" aria-hidden>
      <GlifoG />
    </svg>
  );
}

/** Isotipo + logotipo GEA + "Suites · Sistema interno". Encabezado general cuando se está en /hotel-interno. */
export function GeaMarca() {
  return (
    <span className="flex items-center gap-2.5">
      <GeaIsotipo className="h-9 w-9" />
      <span className="flex flex-col leading-none text-gea-grafito">
        <span className="flex items-end gap-1.5">
          <GeaLogotipo className="h-[15px] w-auto" titulo="GEA" />
          <span className="text-[15px] font-medium leading-none tracking-[0.02em]">Suites</span>
        </span>
        <span className="mt-1.5 whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.04em] text-stone-500 sm:text-[10.5px] sm:tracking-[0.08em]">
          Sistema interno
        </span>
      </span>
    </span>
  );
}

/** Encabezado de la página /hotel-interno: placa beige con el isotipo grande y filete rosa. */
export function GeaEncabezado({ subtitulo, accion }: { subtitulo: string; accion?: React.ReactNode }) {
  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl border border-gea-borde bg-gea-lino p-4 sm:p-5">
      <span className="absolute inset-y-0 left-0 w-1.5 bg-gea-rosa" aria-hidden />
      <div className="flex flex-col gap-3 pl-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <GeaIsotipo className="h-12 w-12 shrink-0 drop-shadow-sm sm:h-14 sm:w-14" />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-end gap-x-2 gap-y-1 text-gea-grafito">
              <GeaLogotipo className="h-[22px] w-auto sm:h-6" titulo="GEA" />
              <span className="text-2xl font-medium leading-none tracking-[0.02em]">Suites</span>
              <span className="text-xs font-semibold uppercase leading-none tracking-[0.12em] text-stone-600">Interno</span>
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
      className="group relative mb-5 flex min-h-[64px] items-center gap-3 overflow-hidden rounded-2xl border border-gea-borde bg-gea-lino p-3 pl-4 transition hover:bg-gea-beige print:hidden"
    >
      <span className="absolute inset-y-0 left-0 w-1.5 bg-gea-rosa" aria-hidden />
      <GeaIsotipo className="h-11 w-11 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-gea-grafito">Entrar a GEA Suites · Interno</span>
        <span className="block text-sm text-stone-600">Caja diaria y turnos de mucamas</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-gea-grafito transition group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
