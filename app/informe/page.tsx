'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, FileDown, FileSpreadsheet, Loader2, Printer, SlidersHorizontal } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/ui';
import { InformeVista } from '@/components/informe/InformeVista';
import { InformeSheet } from '@/components/informe/InformeSheet';
import { rangoInforme, validarParamsInforme, type ParamsInforme } from '@/lib/informe';
import { cargarDatosInforme, descargarInformeCsv, descargarInformePdf, informeDesde, type DatosInforme } from '@/lib/informeDatos';

/** `/informe?desde=YYYY-MM-DD&hasta=YYYY-MM-DD&unidad=UBER` — sin parámetros: este mes, todas las unidades. */
function paramsDesdeUrl(): ParamsInforme {
  const q = new URLSearchParams(window.location.search);
  const mes = rangoInforme('MES');
  return { desde: q.get('desde') ?? mes.desde, hasta: q.get('hasta') ?? mes.hasta, unidad: (q.get('unidad') ?? '').toUpperCase() };
}

export default function InformePage() {
  const [params, setParams] = useState<ParamsInforme | null>(null);
  const [datos, setDatos] = useState<DatosInforme | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<'pdf' | 'csv' | null>(null);
  const [cambiar, setCambiar] = useState(false);

  const cargar = () => {
    setError(null);
    void cargarDatosInforme().then((r) => (r.error !== null ? setError(r.error) : setDatos(r.data)));
  };

  useEffect(() => {
    setParams(paramsDesdeUrl());
    cargar();
    // El modal navega a esta misma ruta con otros parámetros: se relee la URL.
    const onPop = () => setParams(paramsDesdeUrl());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const errorParams = params ? validarParamsInforme(params) : null;
  const inf = useMemo(() => (datos && params && !errorParams ? informeDesde(datos, params) : null), [datos, params, errorParams]);

  async function accion(tipo: 'pdf' | 'csv') {
    if (!inf) return;
    setOcupado(tipo);
    try {
      await (tipo === 'pdf' ? descargarInformePdf(inf) : descargarInformeCsv(inf));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="-mx-4 sm:mx-0">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-0">
        <button type="button" onClick={() => history.back()} className="inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-600 hover:bg-slate-900/5">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Volver
        </button>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <button type="button" onClick={() => setCambiar(true)} className="btn-secondary h-11 px-3 text-sm">
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> Cambiar período
          </button>
          <button type="button" onClick={() => window.print()} disabled={!inf} className="btn-secondary h-11 px-3 text-sm">
            <Printer className="h-4 w-4" aria-hidden /> Imprimir
          </button>
          <button type="button" onClick={() => void accion('csv')} disabled={!inf || ocupado !== null} className="btn-secondary h-11 px-3 text-sm">
            {ocupado === 'csv' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="h-4 w-4" aria-hidden />}
            Excel / CSV
          </button>
          <button type="button" onClick={() => void accion('pdf')} disabled={!inf || ocupado !== null} className="btn-primary h-11 px-3 text-sm">
            {ocupado === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileDown className="h-4 w-4" aria-hidden />}
            Descargar PDF
          </button>
        </div>
      </div>

      {error ? (
        <div className="px-4 sm:px-0">
          <ErrorState mensaje={error} onRetry={cargar} />
        </div>
      ) : errorParams ? (
        <div className="px-4 sm:px-0">
          <ErrorState mensaje={errorParams} />
        </div>
      ) : !inf ? (
        <LoadingState texto="Armando el informe…" />
      ) : (
        <InformeVista inf={inf} />
      )}

      <InformeSheet abierto={cambiar} onClose={() => setCambiar(false)} unidadInicial={params?.unidad ?? ''} />
    </div>
  );
}
