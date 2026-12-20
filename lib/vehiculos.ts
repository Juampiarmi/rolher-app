import type { Vehiculo } from './types';
import { normalizarTexto } from './movimientos';
import { mostrarPatente, normalizarPatente } from './validation';

/** Lo mínimo que necesita el buscador (sirve para fichas y selectores). */
export type VehiculoBuscable = Pick<Vehiculo, 'id' | 'patente' | 'marca' | 'modelo' | 'unidad'> &
  Partial<Pick<Vehiculo, 'anio'>> & {
    /** Reservado: si en el futuro el vehículo tiene chofer asignado, también se busca por él. */
    chofer?: string | null;
  };

/** Patente sin espacios, guiones ni puntos, en minúscula ("AB 123 CD" → "ab123cd"). */
const clavePatente = (s: string) => normalizarPatente(s).toLowerCase();

/**
 * Puntaje de coincidencia (0 = no coincide). Mayor puntaje = mejor resultado.
 *  - La consulta completa se compara contra la patente ignorando espacios,
 *    guiones y mayúsculas: "ab123", "AB-123" y "ab 123 c" encuentran "AB 123 CD".
 *  - Si no, cada palabra debe aparecer en patente, marca, modelo, año, unidad o chofer
 *    (sin acentos ni mayúsculas): "toyota etios" o "etios uber".
 */
export function puntajeVehiculo(v: VehiculoBuscable, consulta: string): number {
  const q = normalizarTexto(consulta);
  if (!q) return 1;
  const pat = clavePatente(v.patente);
  const qPat = clavePatente(q);
  if (qPat) {
    if (pat === qPat) return 100;
    if (pat.startsWith(qPat)) return 80;
    if (pat.includes(qPat)) return 60;
  }
  const texto = normalizarTexto([v.marca, v.modelo, v.anio ?? '', v.unidad, v.chofer ?? ''].join(' '));
  const palabras = q.split(/\s+/).filter(Boolean);
  const ok = palabras.every((w) => {
    const wp = clavePatente(w);
    return texto.includes(w) || (wp !== '' && pat.includes(wp));
  });
  if (!ok) return 0;
  // Coincidencia al inicio de marca o modelo pesa más que en el medio.
  const alInicio = palabras.some((w) => normalizarTexto(v.marca).startsWith(w) || normalizarTexto(v.modelo).startsWith(w));
  return alInicio ? 40 : 20;
}

/** Filtra y ordena: mejores coincidencias primero, y a igual puntaje por patente. */
export function buscarVehiculos<T extends VehiculoBuscable>(lista: readonly T[], consulta: string): T[] {
  const q = consulta.trim();
  const conPuntaje = lista.map((v) => ({ v, p: puntajeVehiculo(v, q) })).filter((x) => x.p > 0);
  conPuntaje.sort((a, b) => b.p - a.p || a.v.patente.localeCompare(b.v.patente));
  return conPuntaje.map((x) => x.v);
}

/** Texto de una opción: "AB 123 CD · Toyota Etios". */
export const etiquetaVehiculo = (v: VehiculoBuscable) =>
  `${mostrarPatente(v.patente)} · ${[v.marca, v.modelo].filter(Boolean).join(' ')}`.trim();

/** "Mostrando 3 de 18 vehículos" / "18 vehículos". */
export function textoConteo(mostrando: number, total: number): string {
  const sust = (n: number) => (n === 1 ? 'vehículo' : 'vehículos');
  return mostrando === total ? `${total} ${sust(total)}` : `Mostrando ${mostrando} de ${total} ${sust(total)}`;
}
