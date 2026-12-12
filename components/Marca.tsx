/**
 * Isotipo RolHer: monograma geométrico "RH" sobre placa slate-900.
 * El travesaño de la H en verde azulado es el mismo tono de "ingresos": la marca
 * habla de plata que entra. Trazos de grosor único y terminaciones rectas.
 */
export function Isotipo({ className = 'h-8 w-8', titulo }: { className?: string; titulo?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo}>
      <rect width="32" height="32" rx="8" fill="#0f172a" />
      <g fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="square" strokeLinejoin="miter">
        <path d="M7.5 23.5V8.5h4.6a3.75 3.75 0 0 1 0 7.5H7.5" />
        <path d="M12.2 16l3.6 7.5" />
        <path d="M19.6 8.5v15M25.6 8.5v15" />
      </g>
      <path d="M19.6 16h6" stroke="#2dd4bf" strokeWidth="2.6" strokeLinecap="square" />
    </svg>
  );
}

/** Isotipo + nombre + subtítulo. `compacta` oculta el subtítulo en pantallas chicas. */
export function Marca({ compacta = false, grande = false }: { compacta?: boolean; grande?: boolean }) {
  return (
    <span className={`flex items-center ${grande ? 'flex-col gap-3 text-center' : 'gap-2.5'}`}>
      <Isotipo className={grande ? 'h-14 w-14' : 'h-8 w-8'} />
      <span className="flex flex-col leading-tight">
        <span className={`font-semibold tracking-tight text-slate-900 ${grande ? 'text-2xl' : 'text-base'}`}>RolHer</span>
        <span
          className={`text-slate-500 ${grande ? 'mt-1 text-sm' : 'text-[11px] font-medium uppercase tracking-wider'} ${
            compacta ? 'hidden sm:block' : ''
          }`}
        >
          Gestión Financiera &amp; Flota
        </span>
      </span>
    </span>
  );
}
