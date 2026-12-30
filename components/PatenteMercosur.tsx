import { formatoPatente, mostrarPatente } from '@/lib/validation';

/**
 * Chapa patente argentina dibujada (solo presentación, no cambia el dato guardado).
 * - Mercosur (AB 123 CD): placa blanca, franja azul oficial #0033A0 con "REPÚBLICA ARGENTINA",
 *   mini emblema a la izquierda y banderita a la derecha.
 * - Formato viejo (ABC 123): la clásica chapa negra con letras blancas.
 * - Cualquier otro texto se muestra igual sobre placa blanca, para no romper registros.
 * Usa colores fijos (no del tema) para que se vea igual de nítida en Modo Claro y Oscuro.
 */
export function PatenteMercosur({ patente, tamano = 'md', className = '' }: { patente: string; tamano?: 'sm' | 'md' | 'lg'; className?: string }) {
  const texto = mostrarPatente(patente);
  const vieja = formatoPatente(patente) === 'VIEJA';
  const t = TAMANOS[tamano];
  return (
    <span
      role="img"
      aria-label={`Patente ${texto}`}
      className={`inline-flex shrink-0 select-none flex-col overflow-hidden rounded-md border align-middle ${
        vieja
          ? 'border-[#3f3f46] bg-[#111111] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_1px_2px_rgba(0,0,0,0.25)]'
          : 'border-[#475569] bg-[#FFFFFF] shadow-[inset_0_-1px_0_rgba(15,23,42,0.08),0_1px_2px_rgba(15,23,42,0.18)]'
      } ${className}`}
    >
      <span
        aria-hidden
        className={`flex items-center justify-between gap-1 font-sans font-semibold leading-none ${t.franja} ${
          vieja ? 'bg-[#111111] text-[#d4d4d8]' : 'bg-[#0033A0] text-[#FFFFFF]'
        }`}
      >
        {!vieja && t.emblemas ? <Emblema /> : <span />}
        <span className="whitespace-nowrap">{vieja ? 'ARGENTINA' : 'REPÚBLICA ARGENTINA'}</span>
        {!vieja && t.emblemas ? <Bandera /> : <span />}
      </span>
      <span
        aria-hidden
        className={`whitespace-nowrap text-center font-mono font-bold uppercase leading-none tracking-widest ${t.cuerpo} ${
          vieja ? 'text-[#F5F5F5]' : 'text-[#0F172A]'
        }`}
      >
        {texto}
      </span>
    </span>
  );
}

const TAMANOS = {
  sm: { franja: 'px-1 py-[1.5px] text-[4.5px] tracking-[0.18em]', cuerpo: 'px-1.5 pb-[3px] pt-[2px] text-[11px]', emblemas: false },
  md: { franja: 'px-1 py-[2px] text-[5.5px] tracking-[0.22em]', cuerpo: 'px-2.5 pb-1 pt-[3px] text-[17px]', emblemas: true },
  lg: { franja: 'px-1.5 py-[3px] text-[7px] tracking-[0.24em]', cuerpo: 'px-3.5 pb-1.5 pt-1 text-[24px]', emblemas: true },
} as const;

/** Mini emblema circular (estrellas del Mercosur estilizadas). */
function Emblema() {
  return (
    <svg viewBox="0 0 10 10" className="h-[1.3em] w-[1.3em] shrink-0" aria-hidden>
      <circle cx="5" cy="5" r="4.2" fill="none" stroke="#FFFFFF" strokeWidth="0.9" />
      <circle cx="3.6" cy="4.2" r="0.8" fill="#FFFFFF" />
      <circle cx="5.6" cy="3.4" r="0.6" fill="#FFFFFF" />
      <circle cx="6.4" cy="5.6" r="0.7" fill="#FFFFFF" />
      <circle cx="4.6" cy="6.6" r="0.5" fill="#FFFFFF" />
    </svg>
  );
}

/** Banderita argentina: celeste, blanco, celeste. */
function Bandera() {
  return (
    <svg viewBox="0 0 15 10" className="h-[1.2em] w-[1.8em] shrink-0 rounded-[1px]" aria-hidden>
      <rect width="15" height="10" fill="#74ACDF" />
      <rect y="3.33" width="15" height="3.34" fill="#FFFFFF" />
      <circle cx="7.5" cy="5" r="1" fill="#F6B40E" />
    </svg>
  );
}
