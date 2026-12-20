'use client';

import { useEffect, useState } from 'react';
import { fetchAccesoHotel } from './hotelData';

// Una sola consulta por carga de la app (el menú y la página comparten la respuesta).
let consulta: Promise<boolean> | null = null;

/**
 * ¿El usuario tiene rol hotel_admin? `null` mientras se consulta.
 * Solo decide qué se MUESTRA: la protección real de los datos es RLS en Supabase.
 */
export function useAccesoHotel(habilitado = true): boolean | null {
  const [acceso, setAcceso] = useState<boolean | null>(null);
  useEffect(() => {
    if (!habilitado) return;
    let vivo = true;
    consulta ??= fetchAccesoHotel();
    void consulta.then((ok) => {
      if (vivo) setAcceso(ok);
      // Un "no" puede ser un corte de red: se vuelve a preguntar en la próxima navegación.
      if (!ok) consulta = null;
    });
    return () => {
      vivo = false;
    };
  }, [habilitado]);
  return acceso;
}
