'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchCategorias } from './data';
import { CATEGORIAS, type Categoria, type TipoMovimiento } from './types';

const EVENTO = 'rolher:categorias';
const TIMEOUT_MS = 6000;

/** Avisa a todos los formularios abiertos que la lista de categorías cambió. */
export function notificarCambioCategorias() {
  window.dispatchEvent(new Event(EVENTO));
}

const FALLBACK: Categoria[] = (['INGRESO', 'EGRESO'] as TipoMovimiento[]).flatMap((tipo) =>
  CATEGORIAS[tipo].map((nombre, i) => ({ id: `fallback-${tipo}-${i}`, nombre, tipo, activa: true, orden: i })),
);

/**
 * Categorías compartidas desde Supabase (tabla `categorias`), con la lista de siempre como
 * respaldo si la tabla todavía no existe o no responde: la carga nunca queda bloqueada.
 */
export function useCategorias() {
  const [lista, setLista] = useState<Categoria[]>(FALLBACK);
  const [origen, setOrigen] = useState<'cargando' | 'supabase' | 'fallback'>('cargando');
  const [error, setError] = useState<string | null>(null);
  const intento = useRef(0);

  const cargar = useCallback(async () => {
    const id = ++intento.current;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetchCategorias(ctrl.signal);
      if (id !== intento.current) return;
      if (res.error === null && res.data.length > 0) {
        setLista(res.data);
        setOrigen('supabase');
        setError(null);
      } else {
        setLista(FALLBACK);
        setOrigen('fallback');
        setError(res.error ?? 'La tabla de categorías está vacía.');
      }
    } catch {
      if (id !== intento.current) return;
      setLista(FALLBACK);
      setOrigen('fallback');
      setError('No se pudieron leer las categorías.');
    } finally {
      clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    void cargar();
    const onCambio = () => void cargar();
    window.addEventListener(EVENTO, onCambio);
    return () => {
      window.removeEventListener(EVENTO, onCambio);
      // Contador de solicitudes (no un nodo DOM): invalida respuestas en vuelo.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      intento.current++;
    };
  }, [cargar]);

  const activas = useMemo(
    () => ({
      INGRESO: lista.filter((c) => c.tipo === 'INGRESO' && c.activa).map((c) => c.nombre),
      EGRESO: lista.filter((c) => c.tipo === 'EGRESO' && c.activa).map((c) => c.nombre),
    }),
    [lista],
  );

  return { lista, activas, origen, error, recargar: cargar };
}
