'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, RotateCw } from 'lucide-react';
import { getSupabase } from '@/lib/supabase';
import type { EstadoAccesoHotel } from '@/lib/hotelData';
import { GeaIsotipo } from './GeaMarca';

const TEXTOS: Record<Exclude<EstadoAccesoHotel, 'admin'>, { titulo: string; texto: string }> = {
  sin_acceso: {
    titulo: 'Tu usuario todavía no está habilitado',
    texto:
      'Iniciaste sesión bien, pero este módulo es privado del equipo del hotel y tu email todavía no figura en la lista de accesos. Falta un solo paso en Supabase: agregarlo a la tabla hotel_accesos.',
  },
  sin_migracion: {
    titulo: 'Falta preparar la base de datos',
    texto:
      'La base todavía no tiene el módulo del hotel. En Supabase → SQL Editor hay que correr la migración 005_hotel_interno.sql (y después la 006) y, a continuación, agregar el email a hotel_accesos.',
  },
  error: {
    titulo: 'No pudimos verificar tu acceso',
    texto: 'Puede ser la conexión. Revisá que tengas internet y probá de nuevo en unos segundos.',
  },
};

/**
 * Pantalla amable para quien entra a /hotel-interno sin rol hotel_admin.
 * Explica el paso que falta en Supabase en lugar de mostrar una pantalla vacía o un error técnico.
 */
export function SinAccesoHotel({ estado }: { estado: Exclude<EstadoAccesoHotel, 'admin'> }) {
  const [email, setEmail] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    void sb.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  const sql = `insert into public.hotel_accesos (email)\nvalues ('${(email ?? 'tu-email@dominio.com').toLowerCase()}')\non conflict do nothing;`;
  const { titulo, texto } = TEXTOS[estado];

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* sin permiso de portapapeles: el texto queda visible para copiarlo a mano */
    }
  };

  return (
    <div className="mx-auto mt-4 max-w-lg overflow-hidden rounded-2xl border border-gea-borde bg-gea-lino">
      <div className="h-1.5 bg-gea-rosa" aria-hidden />
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <GeaIsotipo className="h-12 w-12 shrink-0" titulo="GEA Suites" />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-600">GEA Suites · Interno</p>
            <h1 className="text-lg font-semibold text-gea-grafito">{titulo}</h1>
          </div>
        </div>
        <p className="mt-4 text-[15px] leading-relaxed text-stone-700">{texto}</p>

        {estado !== 'error' && (
          <div className="mt-4 rounded-xl border border-gea-borde bg-white/80 p-4">
            {email && (
              <p className="text-sm text-stone-700">
                Tu email: <span className="break-all font-semibold text-gea-grafito">{email}</span>
              </p>
            )}
            <p className="mt-2 text-sm font-medium text-stone-700">Quien administra Supabase tiene que:</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-stone-700">
              {estado === 'sin_migracion' && <li>Correr las migraciones 005 y 006 en SQL Editor.</li>}
              <li>Abrir Supabase → SQL Editor → New query.</li>
              <li>Pegar esto y tocar Run:</li>
            </ol>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-gea-grafito p-3 font-mono text-[13px] leading-relaxed text-stone-100">
              {sql}
            </pre>
            <button type="button" onClick={() => void copiar()} className="btn-secondary mt-3 w-full" aria-live="polite">
              {copiado ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copiado ? 'Copiado' : 'Copiar instrucción'}
            </button>
            <p className="mt-3 text-xs text-stone-600">Después de eso, volvé a entrar a esta pantalla: no hace falta cerrar sesión.</p>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => window.location.reload()} className="btn-primary">
            <RotateCw className="h-4 w-4" aria-hidden /> Probar de nuevo
          </button>
          <Link href="/" className="btn-secondary">
            Ir al Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
