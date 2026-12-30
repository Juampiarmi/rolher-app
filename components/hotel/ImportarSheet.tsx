'use client';

import { useId, useRef, useState, type ChangeEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Info, Loader2, Lock, Upload } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { fetchMovimientosInternos, importarMovimientosInternos } from '@/lib/hotelData';
import { TURNO_RECEPCION_LABEL } from '@/lib/hotel';
import type { Hoja } from '@/lib/planillas';
import {
  analizarPlanilla,
  filasAImportar,
  marcarCargados,
  resumenImportacion,
  type AnalisisImportacion,
} from '@/lib/hotelImportar';
import { formatFecha, formatMoneda } from '@/lib/format';
import { MEDIO_PAGO_LABEL } from '@/lib/types';

interface Props {
  abierto: boolean;
  onClose: () => void;
  /** Se guardó la importación: `desde` es la primera fecha (para mostrar ese mes). */
  onImportado: (cantidad: number, desde: string) => void;
}

const PROBLEMAS_VISIBLES = 6;

function Dato({ titulo, valor, detalle, tono = 'neutro' }: { titulo: string; valor: string; detalle?: string; tono?: 'neutro' | 'ingreso' | 'egreso' }) {
  return (
    <div className="rounded-xl border border-gea-borde bg-white/80 p-3">
      <p className="text-xs font-medium text-stone-600">{titulo}</p>
      <p
        className={`mt-0.5 text-lg font-semibold tabular-nums ${
          tono === 'ingreso' ? 'text-emerald-700' : tono === 'egreso' ? 'text-orange-700' : 'text-gea-grafito'
        }`}
      >
        {valor}
      </p>
      {detalle && <p className="text-xs text-stone-600">{detalle}</p>}
    </div>
  );
}

export function ImportarSheet({ abierto, onClose, onImportado }: Props) {
  const uid = useId();
  const input = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<string[]>([]);
  const [analisis, setAnalisis] = useState<AnalisisImportacion | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verTodos, setVerTodos] = useState(false);

  const reiniciar = () => {
    setArchivos([]);
    setAnalisis(null);
    setError(null);
    setVerTodos(false);
    if (input.current) input.current.value = '';
  };
  const cerrar = () => {
    if (guardando) return;
    reiniciar();
    onClose();
  };

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const lista = Array.from(e.target.files ?? []);
    if (!lista.length) return;
    setLeyendo(true);
    setError(null);
    setAnalisis(null);
    setVerTodos(false);
    setArchivos(lista.map((f) => f.name));
    try {
      // El lector de Excel se descarga recién cuando se elige un archivo.
      const { leerPlanilla } = await import('@/lib/planillas');
      const hojas: Hoja[] = [];
      for (const f of lista) {
        const leidas = await leerPlanilla(f);
        hojas.push(...leidas.map((h) => ({ ...h, nombre: lista.length > 1 ? `${f.name} · ${h.nombre}` : h.nombre })));
      }
      const a = analizarPlanilla(hojas);
      if (!a.hojas.length) {
        setError(
          'No encontramos la tabla de Ingresos (FECHA, TURNO, RECEPCIONISTA, EFECTIVO, TARJETA, TURNOS) ni la de Egresos (FECHA, CATEGORIA, DETALLE, MONTO). Revisá que la primera fila tenga esos títulos.',
        );
        return;
      }
      if (!a.desde || !a.hasta) {
        setAnalisis(a);
        return;
      }
      // Lo que ya está en la caja en esas fechas, para no duplicar.
      const existentes = await fetchMovimientosInternos(a.desde, a.hasta);
      if (existentes.error !== null) {
        setError(`No se pudo revisar qué ya estaba cargado: ${existentes.error}`);
        return;
      }
      setAnalisis(marcarCargados(a, existentes.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo.');
    } finally {
      setLeyendo(false);
    }
  }

  async function importar() {
    if (!analisis) return;
    const filas = filasAImportar(analisis);
    setGuardando(true);
    setError(null);
    const res = await importarMovimientosInternos(filas);
    setGuardando(false);
    if (res.error !== null) return setError(res.error);
    const desde = analisis.desde ?? filas[0]?.fecha ?? '';
    reiniciar();
    onImportado(res.data, desde);
  }

  const r = analisis ? resumenImportacion(analisis) : null;
  const conIngresos = Boolean(analisis?.hojas.some((h) => h.tipo === 'Ingresos'));
  const conEgresos = Boolean(analisis?.hojas.some((h) => h.tipo === 'Egresos'));
  const problemas = analisis?.problemas ?? [];
  const visibles = verTodos ? problemas : problemas.slice(0, PROBLEMAS_VISIBLES);
  const dias = analisis
    ? Array.from(new Set([...analisis.cierres.map((c) => c.fecha), ...analisis.egresos.map((e) => e.mov.fecha)])).sort()
    : [];

  return (
    <Sheet abierto={abierto} onClose={cerrar} titulo="Importar Excel / CSV" bloqueado={guardando} ancho="2xl">
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-xl border border-gea-borde bg-gea-lino p-4 pl-5">
          <span className="absolute inset-y-0 left-0 w-1 bg-gea-rosa" aria-hidden />
          <p className="text-sm text-stone-700">
            Subí la planilla del mes (<b>.xlsx</b> con las hojas Ingresos y Egresos, o un <b>.csv</b> de cada hoja). Primero ves qué se va a
            cargar y recién al confirmar se guarda. Todo entra como <b>Privado</b>: nada pasa a RolHer hasta que lo declares.
          </p>
        </div>

        <div>
          <input
            ref={input}
            id={`${uid}-archivo`}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            multiple
            onChange={(e) => void elegir(e)}
            className="sr-only"
            disabled={leyendo || guardando}
          />
          <label
            htmlFor={`${uid}-archivo`}
            className={`flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-gea-borde bg-white/70 px-4 py-4 text-center transition hover:border-gea-grafito/40 hover:bg-white ${
              leyendo || guardando ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            {leyendo ? <Loader2 className="h-6 w-6 animate-spin text-stone-600" aria-hidden /> : <Upload className="h-6 w-6 text-stone-600" aria-hidden />}
            <span className="text-base font-semibold text-gea-grafito">
              {leyendo ? 'Leyendo la planilla…' : archivos.length ? 'Elegir otro archivo' : 'Elegir archivo .xlsx o .csv'}
            </span>
            {archivos.length > 0 && !leyendo && (
              <span className="flex max-w-full items-center gap-1.5 text-sm text-stone-600">
                <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden />
                <span className="truncate">{archivos.join(', ')}</span>
              </span>
            )}
          </label>
        </div>

        {error && (
          <p role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span>{error}</span>
          </p>
        )}

        {analisis && r && (
          <section aria-label="Vista previa de la importación" className="space-y-4">
            <p className="text-sm text-stone-700">
              Hojas leídas: {analisis.hojas.map((h) => (h.nombre.toLowerCase() === h.tipo.toLowerCase() ? h.tipo : `${h.nombre} (${h.tipo.toLowerCase()})`)).join(' · ')}
              {analisis.desde && analisis.hasta && (
                <>
                  {' '}
                  · del {formatFecha(analisis.desde)} al {formatFecha(analisis.hasta)}
                </>
              )}
            </p>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {conIngresos && (
                <>
                  <Dato titulo="Cierres de turno" valor={String(r.cierresNuevos)} detalle={`${r.turnos} turnos`} />
                  <Dato titulo="Efectivo" valor={formatMoneda(r.efectivo)} tono="ingreso" />
                  <Dato titulo="Tarjeta" valor={formatMoneda(r.tarjeta)} tono="ingreso" />
                </>
              )}
              {conEgresos && (
                <Dato
                  titulo={`Egresos (${r.egresosNuevos})`}
                  valor={formatMoneda(r.egresos)}
                  detalle={r.retiros ? `incluye ${formatMoneda(r.retiros)} de retiros` : undefined}
                  tono="egreso"
                />
              )}
            </div>

            <ul className="space-y-1.5 text-sm" aria-label="Estado de las filas">
              <li className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                {r.movimientos} {r.movimientos === 1 ? 'movimiento nuevo' : 'movimientos nuevos'} para guardar (cada cierre va en efectivo y tarjeta por separado)
              </li>
              {r.yaCargados > 0 && (
                <li className="flex items-center gap-2 text-amber-800">
                  <Info className="h-4 w-4 shrink-0" aria-hidden />
                  {r.yaCargados} {r.yaCargados === 1 ? 'fila ya estaba cargada' : 'filas ya estaban cargadas'} en la caja: se omiten para no duplicar
                </li>
              )}
              {r.errores > 0 && (
                <li className="flex items-center gap-2 text-rose-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                  {r.errores} {r.errores === 1 ? 'fila con error' : 'filas con error'}: no se importan (corregilas en la planilla o cargalas a mano)
                </li>
              )}
            </ul>

            {problemas.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 bg-white">
                <p className="border-b border-slate-100 px-3 py-2 text-sm font-semibold text-slate-800">Revisar ({problemas.length})</p>
                <ul className="divide-y divide-slate-100" aria-label="Filas para revisar">
                  {visibles.map((p) => (
                    <li key={`${p.hoja}-${p.fila}-${p.texto}`} className="flex gap-2 px-3 py-2 text-sm">
                      <span
                        className={`mt-0.5 inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-semibold ${
                          p.grave ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {p.grave ? 'Error' : 'Aviso'}
                      </span>
                      <span className="min-w-0 text-slate-700">
                        <span className="font-medium text-slate-900">
                          {p.hoja}, fila {p.fila}:
                        </span>{' '}
                        {p.texto}
                      </span>
                    </li>
                  ))}
                </ul>
                {problemas.length > PROBLEMAS_VISIBLES && (
                  <button type="button" onClick={() => setVerTodos((v) => !v)} className="h-11 w-full border-t border-slate-100 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    {verTodos ? 'Ver menos' : `Ver los ${problemas.length}`}
                  </button>
                )}
              </div>
            )}

            {dias.length > 0 && (
              <details className="group rounded-xl border border-slate-200/80 bg-white">
                <summary className="flex h-12 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-slate-800">
                  Ver el detalle por día ({dias.length} días)
                  <span className="text-slate-400 transition group-open:rotate-180" aria-hidden>
                    ▾
                  </span>
                </summary>
                <div className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
                  {dias.map((d) => (
                    <div key={d} className="px-3 py-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{formatFecha(d)}</p>
                      <ul className="mt-1 space-y-1 text-sm">
                        {analisis.cierres
                          .filter((c) => c.fecha === d)
                          .map((c) => (
                            <li key={`c-${c.fila}-${c.hoja}`} className={`flex flex-wrap items-baseline justify-between gap-x-3 ${c.yaCargado ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                              <span className="min-w-0">
                                Cierre {TURNO_RECEPCION_LABEL[c.turno].toLowerCase()}
                                {c.recepcionista ? ` · ${c.recepcionista}` : ''}
                                {c.cantidad !== null ? ` · ${c.cantidad} turnos` : ''}
                                {c.yaCargado && <span className="ml-1">(ya cargado)</span>}
                              </span>
                              <span className="tabular-nums text-emerald-700">
                                {formatMoneda(c.efectivo)} ef. · {formatMoneda(c.tarjeta)} tarj.
                              </span>
                            </li>
                          ))}
                        {analisis.egresos
                          .filter((e) => e.mov.fecha === d)
                          .map((e) => (
                            <li key={`e-${e.fila}-${e.hoja}`} className={`flex flex-wrap items-baseline justify-between gap-x-3 ${e.yaCargado ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                              <span className="min-w-0 break-words">
                                {e.mov.categoria}
                                {e.mov.descripcion ? ` · ${e.mov.descripcion}` : ''}
                                {e.mov.medio_pago !== 'EFECTIVO' ? ` · ${MEDIO_PAGO_LABEL[e.mov.medio_pago]}` : ''}
                                {e.yaCargado && <span className="ml-1">(ya cargado)</span>}
                              </span>
                              <span className="tabular-nums text-orange-700">−{formatMoneda(e.mov.monto)}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button type="button" onClick={cerrar} className="btn-secondary" disabled={guardando}>
                Cancelar
              </button>
              <button type="button" onClick={() => void importar()} className="btn-primary" disabled={guardando || r.movimientos === 0}>
                {guardando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Lock className="h-5 w-5" aria-hidden />}
                {guardando ? 'Importando…' : r.movimientos === 0 ? 'Nada nuevo para importar' : `Importar ${r.movimientos} como Privado`}
              </button>
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
