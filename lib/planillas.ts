/**
 * Lectura de planillas en el navegador, sin dependencias pesadas:
 * - CSV (coma, punto y coma o tabulador; comillas RFC 4180; con o sin BOM).
 * - XLSX: se descomprime con fflate y se leen las hojas (valores ya calculados de cada celda).
 * Solo devuelve celdas (texto o número): la interpretación de columnas es de quien llama.
 */
import { unzipSync, strFromU8 } from 'fflate';

export type Celda = string | number | null;
export interface Hoja {
  nombre: string;
  filas: Celda[][];
}

/** Límite del archivo subido (una planilla mensual pesa decenas de KB). */
export const TAMANO_MAXIMO_PLANILLA = 5 * 1024 * 1024;
/** Límite de lo descomprimido por archivo interno del xlsx (evita "zip bombs"). */
const DESCOMPRIMIDO_MAXIMO = 40 * 1024 * 1024;
const FILAS_MAXIMAS = 5000;
const COLUMNAS_MAXIMAS = 60;

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function separadorProbable(texto: string): string {
  const primera = texto.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const contar = (sep: string) => {
    let n = 0;
    let comillas = false;
    for (const ch of primera) {
      if (ch === '"') comillas = !comillas;
      else if (ch === sep && !comillas) n++;
    }
    return n;
  };
  const candidatos = [';', ',', '\t'].map((s) => [s, contar(s)] as const).sort((a, b) => b[1] - a[1]);
  return candidatos[0]?.[1] ? candidatos[0][0] : ',';
}

export function leerCsv(texto: string, nombre = 'CSV'): Hoja {
  const t = texto.replace(/^\uFEFF/, '');
  const sep = separadorProbable(t);
  const filas: Celda[][] = [];
  let fila: Celda[] = [];
  let campo = '';
  let comillas = false;
  const cerrarCampo = () => {
    if (fila.length < COLUMNAS_MAXIMAS) fila.push(campo.trim() === '' ? null : campo);
    campo = '';
  };
  const cerrarFila = () => {
    cerrarCampo();
    if (filas.length < FILAS_MAXIMAS) filas.push(fila);
    fila = [];
  };
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (comillas) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else comillas = false;
      } else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) cerrarCampo();
    else if (ch === '\n') cerrarFila();
    else if (ch !== '\r') campo += ch;
  }
  if (campo !== '' || fila.length) cerrarFila();
  return { nombre, filas };
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodificar = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const cod = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cod) ? String.fromCodePoint(cod) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });

/** Texto de un nodo con posibles "runs" (<r><t>..</t></r>), sin la guía fonética (<rPh>). */
const textoDe = (xml: string) =>
  decodificar(
    Array.from(xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g), (m) => m[1] ?? '').join(''),
  );

const atributo = (tag: string, nombre: string) => {
  const m = new RegExp(`\\s${nombre}="([^"]*)"`).exec(tag);
  return m ? decodificar(m[1] ?? '') : null;
};

/** "AB12" → índice de columna 27 (base 0). */
function columnaDe(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

function leerHojaXml(xml: string, compartidos: string[]): Celda[][] {
  const filas: Celda[][] = [];
  for (const mf of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(atributo(mf[1] ?? '', 'r'));
    const idx = Number.isInteger(r) && r > 0 ? r - 1 : filas.length;
    if (idx >= FILAS_MAXIMAS) break;
    const fila: Celda[] = [];
    let siguiente = 0;
    for (const mc of (mf[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = mc[1] ?? '';
      const cuerpo = mc[2] ?? '';
      const ref = atributo(attrs, 'r');
      const col = ref ? columnaDe(ref) : siguiente;
      siguiente = col + 1;
      if (col < 0 || col >= COLUMNAS_MAXIMAS) continue;
      const t = atributo(attrs, 't');
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      let valor: Celda = null;
      if (t === 's') valor = v !== undefined ? (compartidos[Number(v)] ?? null) : null;
      else if (t === 'inlineStr') valor = textoDe(cuerpo);
      else if (t === 'str') valor = v !== undefined ? decodificar(v) : null;
      else if (t === 'b' || t === 'e') valor = null;
      else if (v !== undefined && v.trim() !== '') {
        const n = Number(v);
        valor = Number.isFinite(n) ? n : decodificar(v);
      }
      if (typeof valor === 'string' && valor.trim() === '') valor = null;
      while (fila.length < col) fila.push(null);
      fila[col] = valor;
    }
    while (filas.length < idx) filas.push([]);
    filas[idx] = fila;
  }
  return filas;
}

const rutaXlsx = (base: string, target: string) => {
  if (target.startsWith('/')) return target.slice(1);
  const partes = base.split('/').slice(0, -1);
  for (const p of target.split('/')) {
    if (p === '..') partes.pop();
    else if (p !== '.') partes.push(p);
  }
  return partes.join('/');
};

export function leerXlsx(bytes: Uint8Array): Hoja[] {
  let archivos: Record<string, Uint8Array>;
  try {
    archivos = unzipSync(bytes, {
      // Solo las partes XML del libro, y ninguna que descomprimida supere el límite.
      filter: (f) => f.name.startsWith('xl/') && (f.name.endsWith('.xml') || f.name.endsWith('.rels')) && f.originalSize <= DESCOMPRIMIDO_MAXIMO,
    });
  } catch {
    throw new Error('No se pudo abrir el archivo: no parece un Excel (.xlsx) válido.');
  }
  for (const [nombre, contenido] of Object.entries(archivos)) {
    if (contenido.length > DESCOMPRIMIDO_MAXIMO) throw new Error(`El archivo es demasiado grande (${nombre}).`);
  }
  const texto = (ruta: string) => {
    const a = archivos[ruta];
    return a ? strFromU8(a) : null;
  };
  const libro = texto('xl/workbook.xml');
  if (!libro) throw new Error('No se pudo leer el archivo: no parece un Excel (.xlsx) válido.');
  const compartidos = Array.from((texto('xl/sharedStrings.xml') ?? '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g), (m) => textoDe(m[1] ?? ''));
  const rels = new Map<string, string>();
  for (const m of (texto('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\b[^>]*>/g)) {
    const id = atributo(m[0], 'Id');
    const target = atributo(m[0], 'Target');
    if (id && target) rels.set(id, rutaXlsx('xl/workbook.xml', target));
  }
  const hojas: Hoja[] = [];
  for (const m of libro.matchAll(/<sheet\b[^>]*>/g)) {
    const nombre = atributo(m[0], 'name') ?? `Hoja ${hojas.length + 1}`;
    const rid = atributo(m[0], 'r:id');
    const ruta = (rid && rels.get(rid)) || `xl/worksheets/sheet${hojas.length + 1}.xml`;
    const xml = texto(ruta);
    if (xml) hojas.push({ nombre, filas: leerHojaXml(xml, compartidos) });
  }
  if (!hojas.length) throw new Error('El Excel no tiene hojas con datos.');
  return hojas;
}

/** Lee un archivo subido (.xlsx o .csv) y devuelve sus hojas. */
export async function leerPlanilla(archivo: File): Promise<Hoja[]> {
  if (archivo.size > TAMANO_MAXIMO_PLANILLA) throw new Error('El archivo pesa más de 5 MB: no parece una planilla mensual.');
  const nombre = archivo.name.toLowerCase();
  if (nombre.endsWith('.csv') || nombre.endsWith('.txt') || archivo.type === 'text/csv') {
    return [leerCsv(await archivo.text(), archivo.name.replace(/\.(csv|txt)$/i, ''))];
  }
  if (nombre.endsWith('.xlsx') || nombre.endsWith('.xlsm')) return leerXlsx(new Uint8Array(await archivo.arrayBuffer()));
  if (nombre.endsWith('.xls')) throw new Error('El formato .xls (Excel viejo) no se puede leer: guardalo como .xlsx o .csv.');
  if (nombre.endsWith('.ods')) throw new Error('El formato .ods no se puede leer: guardalo como .xlsx o .csv.');
  throw new Error('Elegí un archivo .xlsx o .csv.');
}
