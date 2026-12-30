'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { BookOpen, CalendarClock, Car, LayoutDashboard, ListChecks, Loader2, LogOut, PlusCircle } from 'lucide-react';
import { cerrarSesion } from '@/lib/auth';
import { RUTA_LOGIN } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { Marca } from '@/components/Marca';
import { Guia } from '@/components/guia/Guia';
import { GeaIcono, GeaMarca } from '@/components/hotel/GeaMarca';
import { useAccesoHotel } from '@/lib/useAccesoHotel';
import { TemaToggle } from '@/components/TemaToggle';
import { colorBarra, leerTema } from '@/lib/tema';

type IconoNav = ComponentType<{ className?: string; strokeWidth?: number | string }>;

const NAV: { href: string; label: string; icon: IconoNav }[] = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/movimientos', label: 'Movimientos', icon: ListChecks },
  { href: '/carga', label: 'Carga', icon: PlusCircle },
  { href: '/cuotas', label: 'Cuotas', icon: CalendarClock },
  { href: '/flota', label: 'Flota', icon: Car },
];

/** Módulo privado: solo aparece para usuarios con rol hotel_admin (los datos igual los protege RLS). */
const NAV_HOTEL = { href: '/hotel-interno', label: 'Hotel', icon: GeaIcono };
const RUTA_HOTEL = '/hotel-interno';

const activo = (pathname: string, href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const [saliendo, setSaliendo] = useState(false);
  const [guia, setGuia] = useState(false);
  const enLogin = pathname === RUTA_LOGIN;
  const accesoHotel = useAccesoHotel(!enLogin);
  const nav = accesoHotel ? [...NAV, NAV_HOTEL] : NAV;
  const enHotel = pathname.startsWith(RUTA_HOTEL);

  // RolHer y GEA comparten tema; cambian tipografía, fondo y color de barra según la sección.
  useEffect(() => {
    document.documentElement.setAttribute('data-app', enHotel ? 'gea' : 'rolher');
    const c = colorBarra(leerTema(), enHotel);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', c));
  }, [enHotel]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb || enLogin) return;
    void sb.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
    // Si la sesión se cierra o expira (incluso desde otra pestaña), volver al login.
    const { data } = sb.auth.onAuthStateChange((evento) => {
      if (evento === 'SIGNED_OUT') window.location.replace(RUTA_LOGIN);
    });
    return () => data.subscription.unsubscribe();
  }, [enLogin]);

  async function salir() {
    setSaliendo(true);
    await cerrarSesion();
    window.location.replace(RUTA_LOGIN);
  }

  if (enLogin) return <>{children}</>;

  return (
    <div className="min-h-dvh">
      <header data-app-chrome className="glass sticky top-0 z-30 border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          {/* En el módulo del hotel el encabezado muestra la marca GEA Suites (se distingue de RolHer al instante). */}
          {enHotel ? (
            <Link href={RUTA_HOTEL} className="flex min-h-[44px] min-w-0 items-center rounded-lg" aria-label="GEA Suites · Sistema interno">
              <GeaMarca />
            </Link>
          ) : (
            <Link href="/" className="flex min-h-[44px] min-w-0 items-center rounded-lg" aria-label="RolHer · Gestión Financiera & Flota, ir al Dashboard">
              <Marca />
            </Link>
          )}
          <div className="flex shrink-0 items-center gap-1">
            <nav className="mr-1 hidden gap-1 sm:flex" aria-label="Principal">
              {nav.map(({ href, label, icon: Icon }) => {
                const on = activo(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={on ? 'page' : undefined}
                    title={label}
                    className={`flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition duration-150 active:scale-[0.97] ${
                      on ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-900/5'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                    {/* Entre 640 y 1024px solo íconos: entran las 5 secciones + Guía + Salir sin desbordar. */}
                    <span className={nav.length > 5 ? 'sr-only xl:not-sr-only' : 'sr-only lg:not-sr-only'}>{label}</span>
                  </Link>
                );
              })}
            </nav>
            <TemaToggle gea={enHotel} />
            <button
              type="button"
              onClick={() => setGuia(true)}
              title="Guía de uso"
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/70 px-2.5 text-sm font-semibold text-slate-700 transition duration-150 hover:bg-white active:scale-[0.97] sm:px-3"
            >
              <BookOpen className="h-4 w-4" aria-hidden />
              {/* En celulares angostos queda solo el ícono: entra el selector de tema sin pisar la marca. */}
              <span className="sr-only min-[400px]:not-sr-only">Guía</span>
            </button>
            <button
              type="button"
              onClick={() => void salir()}
              disabled={saliendo}
              title={email ? `Cerrar sesión (${email})` : 'Cerrar sesión'}
              aria-label="Cerrar sesión"
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-500 transition hover:bg-slate-900/5 hover:text-slate-800 disabled:opacity-60"
            >
              {saliendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogOut className="h-4 w-4" aria-hidden />}
              <span className="hidden md:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="pb-safe-nav mx-auto max-w-6xl px-4 pt-5 sm:pb-10">{children}</main>

      {/* Barra inferior móvil */}
      <nav
        data-app-chrome
        className="glass safe-bottom fixed inset-x-0 bottom-0 z-30 border-t sm:hidden"
        aria-label="Principal"
      >
        <ul className={`grid ${nav.length > 5 ? 'grid-cols-6' : 'grid-cols-5'}`}>
          {nav.map(({ href, label, icon: Icon }) => {
            const on = activo(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={on ? 'page' : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-0.5 font-medium transition-colors duration-150 active:scale-[0.97] ${
                    nav.length > 5 ? 'text-[10px] tracking-tight' : 'text-[11px]'
                  } ${
                    on ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors duration-200 ${on ? 'bg-slate-900/[0.07]' : ''}`}>
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <Guia abierto={guia} onClose={() => setGuia(false)} />
    </div>
  );
}
