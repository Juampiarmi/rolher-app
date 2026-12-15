'use client';

import { fetchMovimientos, fetchTraspasos, fetchVehiculos } from './data';
import { entregarArchivo } from './exportar';
import { construirInforme, informeACsv, nombreArchivoInforme, type Informe, type ParamsInforme } from './informe';
import { patentePorId } from './movimientos';
import type { Movimiento, Result, Traspaso } from './types';

export interface DatosInforme {
  movs: Movimiento[];
  patentes: Map<string, string>;
  traspasos: Traspaso[];
}

/** Datos del informe. Flota y traspasos son complementarios: si fallan, el informe sale igual. */
export async function cargarDatosInforme(): Promise<Result<DatosInforme>> {
  const [m, v, t] = await Promise.all([fetchMovimientos(), fetchVehiculos(), fetchTraspasos()]);
  if (m.error !== null) return { data: null, error: m.error };
  return {
    data: { movs: m.data, patentes: patentePorId(v.error === null ? v.data : []), traspasos: t.error === null ? t.data : [] },
    error: null,
  };
}

export const informeDesde = (d: DatosInforme, p: ParamsInforme): Informe => construirInforme(d.movs, d.patentes, d.traspasos, p);

export async function descargarInformePdf(inf: Informe) {
  const { generarInformePdf } = await import('./informePdf');
  const blob = await generarInformePdf(inf);
  return entregarArchivo(blob, nombreArchivoInforme(inf.params, 'pdf'), 'application/pdf');
}

export function descargarInformeCsv(inf: Informe) {
  return entregarArchivo(informeACsv(inf), nombreArchivoInforme(inf.params, 'csv'));
}
