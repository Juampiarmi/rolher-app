/** Variables públicas de Supabase. Módulo sin dependencias: lo usan el navegador y el middleware (Edge). */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** true si las variables de entorno de Supabase están presentes. */
export const supabaseConfigurado = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const MENSAJE_SIN_CONFIG =
  'Supabase no está configurado. Definí NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local.';

/** Rutas públicas (sin sesión). Todo lo demás exige usuario autenticado. */
export const RUTA_LOGIN = '/login';

/** Solo se aceptan destinos internos ("/flota"), nunca URLs externas ni "//host" (open redirect). */
export function destinoSeguro(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (raw === RUTA_LOGIN || raw.startsWith(`${RUTA_LOGIN}?`)) return '/';
  return raw;
}
