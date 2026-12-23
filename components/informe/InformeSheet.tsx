'use client';

import { etiquetaFiltroUnidad, partirFiltroUnidad } from '@/lib/sedes';
import { PlazaChips } from '@/components/PlazaChips';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Eye, FileDown, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { Field } from '@/components/ui';
import { UnidadSelect } from '@/components/UnidadSelect';
import { formatMoneda, hoyISO } from '@/lib/format';
import {
  PERIODOS_INFORME,
  PERIODO_INFORME_LABEL,
  queryInforme,
  rangoInforme,
  textoPeriodo,
  validarParamsInforme,
  type PeriodoInforme,
} from '@/lib/informe';
import { cargarDatosInforme, descargarInformeCsv, descargarInformePdf, informeDesde, type DatosInforme } from '@/lib/informeDatos';

interface Props {
  abierto: boolean;
  onClose: () => void;
  /** Unidad sugerida (la del filtro activo). */
  unidadInicial?: string;
}

/** Informe para el contador: período + unidad → PDF A4, vista imprimible o CSV. */
export function InformeSheet({ abierto, onClose, unidadInicial = '' }: Props) {
  const [periodo, setPeriodo] = useState<PeriodoInforme>('MES');
  const [desde, setDesde] = useState(() => rangoInforme('MES').desde);
  const [hasta, setHasta] = useState(hoyISO);
  const [unidad, setUnidad] = useState(unidadInicial);
  const [datos, setDatos] = useState<DatosInforme | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<'pdf' | 'csv' | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    setUnidad(unidadInicial);
    setAviso(null);
    setError(null);
    let vigente = true;
    void cargarDatosInforme().then((r) => {
      if (!vigente) return;
      if (r.error !== null) setError(r.error);
      else setDatos(r.data);
    });
    return () => {
      vigente = false;
    };
  }, [abierto, unidadInicial]);

  const params = useMemo(() => ({ ...rangoInforme(periodo, desde, hasta), unidad }), [periodo, desde, hasta, unidad]);
  const errorParams = validarParamsInforme(params);
  const inf = useMemo(() => (datos && !errorParams ? informeDesde(datos, params) : null), [datos, params, errorParams]);

  async function pdf() {
    if (!inf) return;
    setOcupado('pdf');
    setAviso(null);
    try {
      const r = await descargarInformePdf(inf);
      if (r === 'descargado') setAviso('PDF descargado.');
    } catch {
      setAviso('No se pudo generar el PDF. Probá con "Ver e imprimir".');
    } finally {
      setOcupado(null);
    }
  }

  async function csv() {
    if (!inf) return;
    setOcupado('csv');
    setAviso(null);
    try {
      const r = await descargarInformeCsv(inf);
      if (r === 'descargado') setAviso(`CSV descargado con ${inf.detalle.length} movimientos.`);
    } catch {
      setAviso('No se pudo generar el archivo.');
    } finally {
      setOcupado(null);
    }
  }

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo="Informes / Contador" bloqueado={ocupado !== null}>
      <p className="mb-4 text-sm text-slate-600">
        Elegí el período y la unidad. El informe trae resumen, comparativo por unidad, medios de pago y el detalle de cada movimiento.
      </p>

      <fieldset className="mb-4">
        <legend className="label">Período</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Período del informe">
          {PERIODOS_INFORME.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={periodo === p}
              onClick={() => setPeriodo(p)}
              className={`h-12 rounded-xl border px-3 text-sm font-semibold transition ${
                periodo === p ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {PERIODO_INFORME_LABEL[p]}
            </button>
          ))}
        </div>
        {periodo === 'RANGO' && (
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Desde" htmlFor="inf-desde">
              <input id="inf-desde" type="date" className="input" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
            </Field>
            <Field label="Hasta" htmlFor="inf-hasta" error={errorParams ?? undefined}>
              <input
                id="inf-hasta"
                type="date"
                className={`input ${errorParams ? 'input-error' : ''}`}
                value={hasta}
                min={desde || undefined}
                onChange={(e) => setHasta(e.target.value)}
              />
            </Field>
          </div>
        )}
      </fieldset>

      <Field label="Unidad" htmlFor="inf-unidad">
        <UnidadSelect id="inf-unidad" value={partirFiltroUnidad(unidad).unidad ?? ''} onChange={setUnidad} opcionTodas="Todas las unidades" />
        <PlazaChips value={unidad} onChange={setUnidad} className="mt-2 w-max max-w-full" />
      </Field>

      <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3" aria-live="polite">
        {error ? (
          <p className="text-sm text-rose-700">{error}</p>
        ) : !datos ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Preparando datos…
          </p>
        ) : !inf ? (
          <p className="text-sm text-slate-500">{errorParams}</p>
        ) : (
          <>
            <p className="text-sm font-medium text-slate-900">
              {textoPeriodo(params)} · {unidad ? etiquetaFiltroUnidad(unidad) : 'Todas las unidades'} · {inf.resumen.cantidad} movimientos
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {[
                ['Ingresos', inf.resumen.ingresos, 'text-teal-700'],
                ['Egresos operativos', inf.resumen.egresos, 'text-orange-700'],
                ['Retiros de socios', inf.resumen.retiros, 'text-slate-700'],
                ['Resultado neto', inf.resumen.resultado, inf.resumen.resultado < 0 ? 'text-rose-600' : 'text-slate-900'],
              ].map(([l, v, c]) => (
                <div key={l as string} className="min-w-0">
                  <dt className="text-xs text-slate-500">{l}</dt>
                  <dd className={`truncate font-semibold tabular-nums ${c}`}>{formatMoneda(v as number)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2">
        <button type="button" onClick={() => void pdf()} disabled={!inf || ocupado !== null} className="btn-primary w-full">
          {ocupado === 'pdf' ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <FileDown className="h-5 w-5" aria-hidden />}
          {ocupado === 'pdf' ? 'Generando PDF…' : 'Descargar informe PDF'}
        </button>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Link
            href={inf ? `/informe?${queryInforme(params)}` : '#'}
            aria-disabled={!inf}
            onClick={(e) => {
              if (!inf) return e.preventDefault();
              // Ya en /informe: recarga con los nuevos parámetros (la página los lee al montar).
              if (window.location.pathname === '/informe') {
                e.preventDefault();
                window.location.assign(`/informe?${queryInforme(params)}`);
                return;
              }
              onClose();
            }}
            className={`btn-secondary w-full ${!inf ? 'pointer-events-none opacity-50' : ''}`}
          >
            <Eye className="h-5 w-5" aria-hidden /> Ver e imprimir
          </Link>
          <button type="button" onClick={() => void csv()} disabled={!inf || ocupado !== null} className="btn-secondary w-full">
            {ocupado === 'csv' ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <FileSpreadsheet className="h-5 w-5" aria-hidden />}
            Excel / CSV del período
          </button>
        </div>
      </div>
      {aviso && (
        <p className="mt-3 text-center text-sm text-slate-600" role="status">
          {aviso}
        </p>
      )}
    </Sheet>
  );
}
