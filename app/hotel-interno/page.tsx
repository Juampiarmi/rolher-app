'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, Lock, ShieldCheck, Wallet } from 'lucide-react';
import { LoadingState } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { CajaInterna } from '@/components/hotel/CajaInterna';
import { TurnosMucamas } from '@/components/hotel/TurnosMucamas';
import { GeaEncabezado } from '@/components/hotel/GeaMarca';
import { SinAccesoHotel } from '@/components/hotel/SinAccesoHotel';
import { useEstadoAccesoHotel } from '@/lib/useAccesoHotel';

type Pestana = 'caja' | 'turnos';
const PESTANAS: { v: Pestana; label: string; icon: typeof Wallet }[] = [
  { v: 'caja', label: 'Caja Interna', icon: Wallet },
  { v: 'turnos', label: 'Turnos Mucamas', icon: CalendarDays },
];

export default function HotelInternoPage() {
  const acceso = useEstadoAccesoHotel();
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

  // Sin rol hotel_admin no se muestra ningún dato; aunque llamara a la API, RLS no devuelve nada.
  if (acceso !== 'admin') return <SinAccesoHotel estado={acceso} />;

  return (
    <>
      <GeaEncabezado
        subtitulo="Caja diaria y turnos del hotel. Privado: no suma en RolHer hasta que lo declares."
        accion={
          <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/70 px-3 text-xs font-semibold text-stone-700 ring-1 ring-inset ring-[#D8CDBE]">
            <ShieldCheck className="h-4 w-4 text-[#2D2C2A]" aria-hidden /> Acceso privado · hotel_admin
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
                on ? 'bg-[#2D2C2A] text-white shadow-sm' : 'text-slate-600 hover:bg-white/70'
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
