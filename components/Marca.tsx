import { useId } from 'react';

/**
 * Isotipo RolHer: monograma geométrico "RH" sobre placa slate-900.
 * Trazo grueso y uniforme, letras con proporción casi cuadrada y aire alrededor.
 * El travesaño de la H en verde azulado es el tono de "ingresos": la marca habla de plata que entra.
 */
export function Isotipo({ className = 'h-9 w-9', titulo }: { className?: string; titulo?: string }) {
  // ids únicos por instancia: el header y el login pueden convivir en el DOM.
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 40 40" className={className} role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo}>
      <defs>
        <linearGradient id={`${uid}-placa`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1e293b" />
          <stop offset="1" stopColor="#0f172a" />
        </linearGradient>
        <clipPath id={`${uid}-caja`}>
          <rect x="0" y="11" width="40" height="18" />
        </clipPath>
      </defs>
      <rect width="40" height="40" rx="10" fill={`url(#${uid}-placa)`} />
      <g clipPath={`url(#${uid}-caja)`} fill="none" stroke="#ffffff" strokeWidth="3.6" strokeLinejoin="miter">
        {/* R: asta, panza y pierna */}
        <path d="M8.4 29V12.8h4.4a3.45 3.45 0 0 1 0 6.9H8.4" />
        <path d="M12.6 19.7l4.4 10.2" />
        {/* H: dos astas */}
        <path d="M23.6 11v18M31.6 11v18" />
      </g>
      {/* Travesaño teal entre las astas de la H */}
      <path d="M25.4 20h4.4" stroke="#2dd4bf" strokeWidth="3.6" />
    </svg>
  );
}

/** Isotipo + nombre + subtítulo. `compacta` oculta el subtítulo en pantallas chicas. */
export function Marca({ compacta = false, grande = false }: { compacta?: boolean; grande?: boolean }) {
  return (
    <span className={`flex items-center ${grande ? 'flex-col gap-3 text-center' : 'gap-2.5'}`}>
      <Isotipo className={grande ? 'h-16 w-16 drop-shadow-sm' : 'h-9 w-9'} />
      <span className="flex flex-col leading-none">
        <span className={`font-bold tracking-[-0.02em] text-slate-900 ${grande ? 'text-[28px]' : 'text-[17px]'}`}>RolHer</span>
        <span
          className={`text-slate-500 ${grande ? 'mt-2 text-sm' : 'mt-1 whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.04em] sm:text-[10.5px] sm:tracking-[0.08em]'} ${
            compacta ? 'hidden sm:block' : ''
          }`}
        >
          Gestión Financiera &amp; Flota
        </span>
      </span>
    </span>
  );
}
