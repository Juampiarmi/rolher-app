'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Lock, ShieldCheck, Wallet } from 'lucide-react';
import { Card, EmptyState, LoadingState, PageHeader } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { CajaInterna } from '@/components/hotel/CajaInterna';
import { TurnosMucamas } from '@/components/hotel/TurnosMucamas';
import { NOMBRE_HOTEL } from '@/lib/hotel';
import { useAccesoHotel } from '@/lib/useAccesoHotel';

type Pestana = 'caja' | 'turnos';
const PESTANAS: { v: Pestana; label: string; icon: typeof Wallet }[] = [
  { v: 'caja', label: 'Caja Interna', icon: Wallet },
  { v: 'turnos', label: 'Turnos Mucamas', icon: CalendarDays },
];

export default function HotelInternoPage() {
  const acceso = useAccesoHotel();
  const [pestana, setPestana] = useState<Pestana>('caja');

  // La pestaña queda en la URL (?tab=turnos) para volver directo desde el celular.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'turnos') setPestana('turnos');
  }, []);
  const elegir = (p: Pestana) => {
    setPestana(p);
    const url = new URL(window.location.href);
    if (p === 'turnos') url.searchParams.set('tab', 'turnos');
    else url.searchParams.delete('tab');
    window.history.replaceState(null, '', url);
  };

  if (acceso === null) return <LoadingState texto="Verificando acceso…" />;

  if (!acceso) {
    // Sin rol hotel_admin no se muestra nada; aunque llamara a la API, RLS no devuelve datos.
    return (
      <Card className="mx-auto mt-6 max-w-lg">
        <EmptyState
          titulo="Sección privada"
          texto="Este módulo es solo para el equipo del hotel. Si necesitás acceso, pedí que agreguen tu email en la configuración (hotel_accesos)."
          action={
            <Link href="/" className="btn-secondary">
              Volver al Dashboard
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        title={`${NOMBRE_HOTEL} · Interno`}
        subtitle="Caja diaria y turnos del hotel. Privado: no suma en RolHer hasta que lo declares."
        action={
          <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-900/5 px-3 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-900/10">
            <ShieldCheck className="h-4 w-4 text-teal-700" aria-hidden /> Acceso privado · hotel_admin
          </span>
        }
      />
      <ConfigBanner />

      <div className="glass mb-5 grid grid-cols-2 gap-1 rounded-2xl border p-1" role="tablist" aria-label="Secciones del hotel">
        {PESTANAS.map(({ v, label, icon: Icon }) => {
          const on = pestana === v;
          return (
            <button
              key={v}
              id={`tab-${v}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${v}`}
              onClick={() => elegir(v)}
              className={`flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition sm:text-base ${
                on ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>

      <div id={`panel-${pestana}`} role="tabpanel" aria-labelledby={`tab-${pestana}`}>
        {pestana === 'caja' ? <CajaInterna /> : <TurnosMucamas />}
      </div>

      <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
        <Lock className="h-3.5 w-3.5" aria-hidden /> Solo los usuarios con rol hotel_admin ven esta sección y sus datos.
      </p>
    </>
  );
}
