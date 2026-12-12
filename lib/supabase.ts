import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseConfigurado } from './env';

export { MENSAJE_SIN_CONFIG, supabaseConfigurado } from './env';

let client: SupabaseClient | null = null;

/**
 * Cliente singleton del navegador. La sesión se guarda en cookies (no en localStorage)
 * para que el middleware pueda validarla antes de servir cada ruta.
 * Devuelve null si faltan las variables de entorno.
 */
export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigurado) return null;
  if (!client) client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return client;
}
