import { BADGE_UNIDAD } from '@/lib/unidadesColor';
import { SEDE_LABEL, tieneSede, type Sede } from '@/lib/sedes';

/**
 * Badge de unidad de negocio con su color de identidad. El nombre siempre va escrito.
 * Si se pasa `sede` y la unidad es UBER, suma la plaza (Tucumán / Salta) en el mismo badge.
 */
export function UnidadBadge({ unidad, sede }: { unidad: string; sede?: Sede }) {
  const plaza = sede && tieneSede(unidad) ? SEDE_LABEL[sede] : null;
  return (
    <span
      className={`inline-flex h-6 items-center rounded-md px-2 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
        BADGE_UNIDAD[unidad] ?? BADGE_UNIDAD.ESTRUCTURA
      }`}
    >
      {unidad}
      {plaza && (
        <>
          <span className="mx-1.5 h-3 w-px bg-current opacity-30" aria-hidden />
          <span className="font-medium normal-case tracking-normal">
            <span className="sr-only">plaza </span>
            {plaza}
          </span>
        </>
      )}
    </span>
  );
}
