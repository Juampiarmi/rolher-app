'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { aplicarTema, leerTema, type Tema } from '@/lib/tema';

/** Selector Sol / Luna: alterna Modo Claro (A) y Modo Oscuro (B). Solo cambia la presentación. */
export function TemaToggle({ gea }: { gea: boolean }) {
  // null hasta montar: el servidor no sabe el tema guardado (evita desajustes de hidratación).
  const [tema, setTema] = useState<Tema | null>(null);
  useEffect(() => setTema(leerTema()), []);
  const oscuro = tema === 'oscuro';
  const alternar = () => {
    const nuevo: Tema = oscuro ? 'claro' : 'oscuro';
    aplicarTema(nuevo, gea);
    setTema(nuevo);
  };
  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      title={oscuro ? 'Modo claro' : 'Modo oscuro'}
      aria-pressed={tema === null ? undefined : oscuro}
      className="relative grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-600 transition duration-150 hover:bg-slate-900/5 hover:text-slate-900 active:scale-[0.94]"
    >
      {tema !== null && (
        <span key={tema} className="grid animate-[tema-giro_.35s_ease-out] place-items-center">
          {oscuro ? <Moon className="h-[18px] w-[18px]" aria-hidden /> : <Sun className="h-[18px] w-[18px]" aria-hidden />}
        </span>
      )}
    </button>
  );
}
