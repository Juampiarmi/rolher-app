/**
 * Badge de unidad de negocio con color propio. El nombre siempre va escrito:
 * el color ayuda a escanear, pero nunca es la única pista.
 * Tonos elegidos lejos del verde azulado (ingreso) y del naranja (egreso).
 */
const ESTILOS: Record<string, string> = {
  UBER: 'bg-sky-50 text-sky-800 ring-sky-200',
  TRY: 'bg-violet-50 text-violet-800 ring-violet-200',
  HOTEL: 'bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-200',
  ESTRUCTURA: 'bg-slate-100 text-slate-700 ring-slate-300',
};

export function UnidadBadge({ unidad }: { unidad: string }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-md px-2 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
        ESTILOS[unidad] ?? ESTILOS.ESTRUCTURA
      }`}
    >
      {unidad}
    </span>
  );
}
