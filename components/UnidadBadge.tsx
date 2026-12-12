import { BADGE_UNIDAD } from '@/lib/unidadesColor';

/** Badge de unidad de negocio con su color de identidad. El nombre siempre va escrito. */
export function UnidadBadge({ unidad }: { unidad: string }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-md px-2 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
        BADGE_UNIDAD[unidad] ?? BADGE_UNIDAD.ESTRUCTURA
      }`}
    >
      {unidad}
    </span>
  );
}
