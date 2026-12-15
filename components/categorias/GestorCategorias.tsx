'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, Loader2, Plus } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { insertCategoria, setCategoriaActiva } from '@/lib/data';
import { notificarCambioCategorias, useCategorias } from '@/lib/useCategorias';
import { CATEGORIA_RETIRO, type Categoria, type TipoMovimiento } from '@/lib/types';
import { normalizarNombreCategoria, validarNombreCategoria } from '@/lib/validation';

/** Alta y archivo de categorías compartidas. Nunca se borran: los movimientos históricos las conservan. */
export function GestorCategorias({ abierto, onClose, tipoInicial = 'EGRESO' }: { abierto: boolean; onClose: () => void; tipoInicial?: TipoMovimiento }) {
  const { lista, origen, error: errorCarga } = useCategorias();
  const [tipo, setTipo] = useState<TipoMovimiento>(tipoInicial);
  const [nombre, setNombre] = useState('');
  const [tocado, setTocado] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const delTipo = useMemo(() => lista.filter((c) => c.tipo === tipo), [lista, tipo]);
  const activas = delTipo.filter((c) => c.activa);
  const archivadas = delTipo.filter((c) => !c.activa);
  const errorNombre = validarNombreCategoria(nombre, tipo, lista);
  const soloLectura = origen !== 'supabase';

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (errorNombre || ocupado || soloLectura) return;
    const n = normalizarNombreCategoria(nombre);
    setOcupado('nuevo');
    setError(null);
    const r = await insertCategoria({ nombre: n, tipo });
    setOcupado(null);
    if (r.error !== null) {
      setError(r.error);
      return;
    }
    setNombre('');
    setTocado(false);
    setAviso(`"${n}" agregada a ${tipo === 'INGRESO' ? 'ingresos' : 'egresos'}.`);
    notificarCambioCategorias();
  }

  async function cambiar(c: Categoria, activa: boolean) {
    if (!activa && obligatoria(c)) {
      setError(`"${CATEGORIA_RETIRO}" es obligatoria: separa los retiros personales de los gastos del negocio.`);
      return;
    }
    if (!activa && activas.length <= 1) {
      setError('Tiene que quedar al menos una categoría activa de este tipo.');
      return;
    }
    setOcupado(c.id);
    setError(null);
    const r = await setCategoriaActiva(c.id, activa);
    setOcupado(null);
    if (r.error !== null) {
      setError(r.error);
      return;
    }
    setAviso(activa ? `"${c.nombre}" reactivada.` : `"${c.nombre}" archivada. Los movimientos que ya la tienen no cambian.`);
    notificarCambioCategorias();
  }

  const obligatoria = (c: Categoria) => c.tipo === 'EGRESO' && c.nombre === CATEGORIA_RETIRO;

  const fila = (c: Categoria) => (
    <li key={c.id} className="flex min-h-[52px] items-center justify-between gap-3 px-3 py-1.5">
      <span className={`min-w-0 truncate text-[15px] ${c.activa ? 'font-medium text-slate-900' : 'text-slate-400 line-through decoration-slate-300'}`}>
        {c.nombre}
      </span>
      {obligatoria(c) && c.activa ? (
        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600" title="Separa los retiros personales de los gastos del negocio">
          Obligatoria
        </span>
      ) : (
      <button
        type="button"
        onClick={() => void cambiar(c, !c.activa)}
        disabled={Boolean(ocupado) || soloLectura}
        className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition disabled:opacity-40 ${
          c.activa ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-900' : 'text-teal-700 hover:bg-teal-50'
        }`}
      >
        {ocupado === c.id ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : c.activa ? (
          <Archive className="h-4 w-4" aria-hidden />
        ) : (
          <ArchiveRestore className="h-4 w-4" aria-hidden />
        )}
        {c.activa ? 'Archivar' : 'Reactivar'}
        <span className="sr-only"> {c.nombre}</span>
      </button>
      )}
    </li>
  );

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo="Gestionar categorías" bloqueado={ocupado !== null}>
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Tipo de categoría">
        {(['INGRESO', 'EGRESO'] as TipoMovimiento[]).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            onClick={() => {
              setTipo(t);
              setTocado(false);
              setError(null);
              setAviso(null);
            }}
            className={`h-11 rounded-lg text-base font-semibold transition ${tipo === t ? 'bg-white text-slate-900 shadow-card' : 'text-slate-500'}`}
          >
            {t === 'INGRESO' ? 'Ingresos' : 'Egresos'}
          </button>
        ))}
      </div>

      {soloLectura && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          {origen === 'cargando' ? 'Cargando categorías…' : `Mostrando la lista base. ${errorCarga ?? ''}`}
        </p>
      )}

      <form onSubmit={agregar} noValidate className="mb-2">
        <label htmlFor="cat-nueva" className="label">
          Nueva categoría de {tipo === 'INGRESO' ? 'ingresos' : 'egresos'}
        </label>
        <div className="flex gap-2">
          <input
            id="cat-nueva"
            type="text"
            maxLength={40}
            autoComplete="off"
            placeholder={tipo === 'INGRESO' ? 'Ej. Venta de chatarra' : 'Ej. GNC, Lavado, Ropa blanca'}
            value={nombre}
            onChange={(e) => {
              setNombre(e.target.value);
              setAviso(null);
            }}
            aria-invalid={(tocado && Boolean(errorNombre)) || undefined}
            className={`input flex-1 ${tocado && errorNombre ? 'input-error' : ''}`}
            disabled={soloLectura}
          />
          <button type="submit" className="btn-primary shrink-0 px-4" disabled={soloLectura || ocupado !== null || !nombre.trim()}>
            {ocupado === 'nuevo' ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Plus className="h-5 w-5" aria-hidden />}
            Agregar
          </button>
        </div>
        <p className={`mt-1.5 text-sm ${tocado && errorNombre ? 'text-rose-600' : 'text-slate-500'}`}>
          {tocado && errorNombre ? errorNombre : 'La ve todo el equipo al instante.'}
        </p>
      </form>

      {error && (
        <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
          {error}
        </p>
      )}
      {aviso && !error && (
        <p role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
          {aviso}
        </p>
      )}

      <h3 className="mb-1.5 mt-4 text-sm font-semibold text-slate-900">
        Activas <span className="font-normal tabular-nums text-slate-500">· {activas.length}</span>
      </h3>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white/70">{activas.map(fila)}</ul>

      {archivadas.length > 0 && (
        <>
          <h3 className="mb-1.5 mt-5 text-sm font-semibold text-slate-900">
            Archivadas <span className="font-normal tabular-nums text-slate-500">· {archivadas.length}</span>
          </h3>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white/50">{archivadas.map(fila)}</ul>
        </>
      )}
      <p className="mt-4 text-xs text-slate-500">
        Archivar oculta la categoría al cargar, pero los movimientos que ya la usan la conservan y siguen apareciendo en
        reportes y filtros.
      </p>
    </Sheet>
  );
}
