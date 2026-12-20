import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { RUTA_LOGIN, SUPABASE_ANON_KEY, SUPABASE_URL, supabaseConfigurado } from '@/lib/env';

/**
 * Guard de autenticación: toda ruta de la app exige sesión de Supabase.
 * - Sin sesión → /login?next=<ruta pedida>
 * - Con sesión en /login → /
 * - También refresca el token y reescribe las cookies cuando vence.
 */
export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const enLogin = pathname === RUTA_LOGIN;

  const redirigir = (destino: string, next?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = destino;
    url.search = next ? `?next=${encodeURIComponent(next)}` : '';
    return NextResponse.redirect(url);
  };

  // Sin credenciales no hay forma de autenticar: solo se puede ver /login (con el aviso de configuración).
  if (!supabaseConfigurado) return enLogin ? NextResponse.next() : redirigir(RUTA_LOGIN);

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // getClaims valida la firma del JWT (no confía ciegamente en la cookie).
  const { data } = await supabase.auth.getClaims();
  const autenticado = Boolean(data?.claims?.sub);

  if (!autenticado && !enLogin) return redirigir(RUTA_LOGIN, pathname + search);
  if (autenticado && enLogin) return redirigir('/');

  return response;
}

export const config = {
  // Excluye assets estáticos, íconos, manifest y service worker.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:png|svg|ico|webp|jpg|jpeg|webmanifest)$).*)'],
};
