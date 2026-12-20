'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { Vehiculo } from '@/lib/types';
import { mostrarPatente } from '@/lib/validation';
import { buscarVehiculos } from '@/lib/vehiculos';

type Opcion = { id: string; v: Vehiculo | null };

/**
 * Selector de vehículo con búsqueda (reemplaza al <select> largo).
 * Cerrado se ve como un input; al tocarlo se transforma en un campo de búsqueda
 * con la lista debajo. La lista va en el flujo de la página (no flotante) para
 * que nunca quede recortada dentro de un modal con scroll.
 * La primera opción siempre es la vacía ("Sin patente / General" o "Todos").
 */
export function VehiculoCombobox({
  id,
  value,
  onChange,
  vehiculos,
  etiquetaVacia,
  disabled = false,
  invalido = false,
  describedBy,
  onBlur,
  unidad,
}: {
  id: string;
  value: string;
  onChange: (id: string) => void;
  vehiculos: readonly Vehiculo[];
  etiquetaVacia: string;
  disabled?: boolean;
  invalido?: boolean;
  describedBy?: string;
  onBlur?: () => void;
  /** Unidad a la que está acotada la lista (solo para el mensaje sin resultados). */
  unidad?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState('');
  const [activo, setActivo] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const listaId = useId();

  const seleccionado = vehiculos.find((v) => v.id === value) ?? null;
  const opciones = useMemo<Opcion[]>(
    () => [{ id: '', v: null }, ...buscarVehiculos(vehiculos, q).map((v) => ({ id: v.id, v }))],
    [vehiculos, q],
  );
  const coincidencias = opciones.length - 1;

  const cerrar = (devolverFoco: boolean) => {
    setAbierto(false);
    setQ('');
    onBlur?.();
    if (devolverFoco) requestAnimationFrame(() => boton.current?.focus());
  };

  const elegir = (o: Opcion) => {
    onChange(o.id);
    cerrar(true);
  };

  const abrir = () => {
    if (disabled) return;
    setQ('');
    setAbierto(true);
  };

  // Al abrir: foco en la búsqueda, opción activa = la elegida y la lista a la vista
  // (en móvil el teclado tapa la mitad de abajo).
  useEffect(() => {
    if (!abierto) return;
    input.current?.focus({ preventScroll: true });
    raiz.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    // Mientras se escribe, la mejor coincidencia queda activa (Enter la elige).
    // Sin coincidencias no queda nada activo: Enter no debe desvincular el vehículo por accidente.
    setActivo(q.trim() ? (coincidencias > 0 ? 1 : -1) : Math.max(0, opciones.findIndex((o) => o.id === value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cambiar la búsqueda o al abrir
  }, [q, abierto]);

  // Tocar fuera cierra sin cambiar la selección.
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) cerrar(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cerrar es estable en la práctica
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    lista.current?.querySelector<HTMLElement>(`[data-i="${activo}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activo, abierto]);

  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((i) => Math.min(opciones.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = opciones[activo];
      if (o) elegir(o);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // no cerrar el modal que contiene al selector
      cerrar(true);
    } else if (e.key === 'Tab') {
      cerrar(false);
    }
  };

  if (!abierto) {
    return (
      <button
        ref={boton}
        id={id}
        type="button"
        onClick={abrir}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={false}
        aria-describedby={describedBy}
        className={`input flex items-center gap-2 text-left ${invalido ? 'input-error' : ''}`}
      >
        <span className="min-w-0 flex-1 truncate">
          {seleccionado ? (
            <>
              <span className="font-semibold tracking-wide tabular-nums">{mostrarPatente(seleccionado.patente)}</span>
              <span className="text-slate-500"> · {[seleccionado.marca, seleccionado.modelo].filter(Boolean).join(' ')}</span>
            </>
          ) : (
            <span className={disabled ? '' : 'text-slate-600'}>{etiquetaVacia}</span>
          )}
        </span>
        <ChevronDown className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
      </button>
    );
  }

  return (
    <div ref={raiz} className="min-w-0">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          inputMode="search"
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={teclas}
          placeholder="Patente, marca o modelo…"
          aria-expanded
          aria-controls={listaId}
          aria-autocomplete="list"
          aria-activedescendant={activo >= 0 ? `${listaId}-${activo}` : undefined}
          aria-describedby={describedBy}
          className="input pl-11 pr-12"
        />
        <button
          type="button"
          onClick={() => cerrar(true)}
          aria-label="Cerrar búsqueda de vehículo"
          className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <ul
        ref={lista}
        id={listaId}
        role="listbox"
        aria-label="Vehículos"
        className="mt-1.5 max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-slate-200/80 bg-white p-1 shadow-lg shadow-slate-900/5"
      >
        {opciones.map((o, i) => {
          const elegido = o.id === value;
          return (
            <li
              key={o.id || 'vacia'}
              id={`${listaId}-${i}`}
              data-i={i}
              role="option"
              aria-selected={elegido}
              // pointerdown evita que el input pierda el foco antes del click.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => elegir(o)}
              onMouseMove={() => setActivo(i)}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${
                i === activo ? 'bg-slate-100' : ''
              } ${o.v ? '' : 'border-b border-slate-100 pb-2.5'}`}
            >
              <span className="min-w-0 flex-1">
                {o.v ? (
                  <>
                    <span className="block font-semibold tracking-wide text-slate-900 tabular-nums">{mostrarPatente(o.v.patente)}</span>
                    <span className="block truncate text-sm text-slate-500">
                      {[o.v.marca, o.v.modelo].filter(Boolean).join(' ')} · {o.v.unidad}
                    </span>
                  </>
                ) : (
                  <span className="block font-medium text-slate-700">{etiquetaVacia}</span>
                )}
              </span>
              {elegido && <Check className="h-5 w-5 shrink-0 text-teal-700" aria-hidden />}
            </li>
          );
        })}
        {coincidencias === 0 && (
          <li role="presentation" className="px-3 py-3 text-sm text-slate-500">
            {vehiculos.length === 0
              ? `No hay vehículos${unidad ? ` en ${unidad}` : ''}.`
              : `Ningún vehículo${unidad ? ` de ${unidad}` : ''} coincide con “${q.trim()}”.`}
          </li>
        )}
      </ul>
      <p className="sr-only" aria-live="polite">
        {q.trim() ? `${coincidencias} ${coincidencias === 1 ? 'vehículo' : 'vehículos'}` : ''}
      </p>
    </div>
  );
}
