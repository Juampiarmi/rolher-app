'use client';

import { useEffect, useState } from 'react';
import { fetchEstadoAccesoHotel, type EstadoAccesoHotel } from './hotelData';

// Una sola consulta por carga de la app (el menú, el Dashboard y la página comparten la respuesta).
let consulta: Promise<EstadoAccesoHotel> | null = null;

/**
 * Estado del acceso al módulo interno del hotel. `null` mientras se consulta.
 * Solo decide qué se MUESTRA: la protección real de los datos es RLS en Supabase.
 */
export function useEstadoAccesoHotel(habilitado = true): EstadoAccesoHotel | null {
  const [estado, setEstado] = useState<EstadoAccesoHotel | null>(null);
  useEffect(() => {
    if (!habilitado) return;
    let vivo = true;
    consulta ??= fetchEstadoAccesoHotel();
    void consulta.then((e) => {
      if (vivo) setEstado(e);
      // Un "no" puede ser un corte de red o un permiso recién dado: se vuelve a preguntar en la próxima navegación.
      if (e !== 'admin') consulta = null;
    });
    return () => {
      vivo = false;
    };
  }, [habilitado]);
  return estado;
}

/** ¿El usuario tiene rol hotel_admin? `null` mientras se consulta. */
export function useAccesoHotel(habilitado = true): boolean | null {
  const estado = useEstadoAccesoHotel(habilitado);
  return estado === null ? null : estado === 'admin';
}
