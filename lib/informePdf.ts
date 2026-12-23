/**
 * PDF A4 del informe para el contador, generado en el navegador (descarga directa).
 * jsPDF se carga recién al generar, para no sumar peso al resto de la app.
 * Las fuentes estándar de PDF solo cubren Latin-1: todo texto pasa por `t()`.
 */
import type { jsPDF } from 'jspdf';
import { formatMoneda } from './format';
import { MEDIO_PAGO_LABEL } from './types';
import { etiquetaFilaUnidad, fechaCorta, plazasBajoUber, textoPeriodo, textoUnidadInforme, type Informe } from './informe';
import { SEDE_LABEL } from './sedes';

const TINTA: [number, number, number] = [15, 23, 42];
const GRIS: [number, number, number] = [100, 116, 139];
const LINEA: [number, number, number] = [226, 232, 240];
const TEAL: [number, number, number] = [13, 148, 136];
const NARANJA: [number, number, number] = [194, 65, 12];
const ROJO: [number, number, number] = [225, 29, 72];

/** Reemplaza caracteres fuera de Latin-1 (signo menos tipográfico, espacios finos, flechas). */
const t = (s: string) =>
  s
    .replace(/[−‒–—]/g, '-')
    .replace(/[   ]/g, ' ')
    .replace(/→/g, '->')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x00-\xff]/g, '');

const $ = (n: number) => t(formatMoneda(n));
const pct = (n: number | null) => (n === null ? '-' : `${(n * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`);

/** Isotipo RH vectorial (misma geometría que el SVG, escala 40 → `lado` mm). */
function isotipo(doc: jsPDF, x: number, y: number, lado: number) {
  const k = lado / 40;
  const P = (px: number, py: number): [number, number] => [x + px * k, y + py * k];
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(x, y, lado, lado, 10 * k, 10 * k, 'F');
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(3.6 * k);
  doc.setLineCap('butt');
  doc.setLineJoin('miter');
  // R: asta + panza (dos cuartos de círculo en Bézier) + pierna
  const r = 3.45 * k;
  const c = 0.5523 * r;
  const [sx, sy] = P(8.4, 29);
  doc.lines(
    [
      [0, -16.2 * k],
      [4.4 * k, 0],
      [c, 0, r, r - c, r, r],
      [0, c, c - r, r, -r, r],
      [-4.4 * k, 0],
    ],
    sx,
    sy,
    [1, 1],
    'S',
    false,
  );
  doc.line(...P(12.6, 19.7), ...P(16.6, 29));
  // H
  doc.line(...P(23.6, 11), ...P(23.6, 29));
  doc.line(...P(31.6, 11), ...P(31.6, 29));
  doc.setDrawColor(45, 212, 191);
  doc.line(...P(25.4, 20), ...P(29.8, 20));
}

interface AutoTableDoc {
  lastAutoTable?: { finalY: number };
}

export async function generarInformePdf(inf: Informe): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const W = 210;
  const M = 14;
  const finalY = () => (doc as unknown as AutoTableDoc).lastAutoTable?.finalY ?? 0;
  const unidad = inf.params.unidad ? textoUnidadInforme(inf.params) : 'Todas las unidades';

  doc.setProperties({ title: t(`RolHer - Informe ${textoPeriodo(inf.params)}`), author: 'RolHer', subject: 'Informe para el contador' });

  // ---- Encabezado corporativo
  doc.setFillColor(...TINTA);
  doc.rect(0, 0, W, 30, 'F');
  isotipo(doc, M, 8, 14);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('RolHer', M + 18, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(t('GESTIÓN FINANCIERA & FLOTA'), M + 18, 20);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Informe para el contador', W - M, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(t(`Período auditado: ${textoPeriodo(inf.params)}`), W - M, 17.5, { align: 'right' });
  doc.text(t(`Unidad: ${unidad} · Emitido el ${fechaCorta(inf.emitido)}`), W - M, 22, { align: 'right' });

  // ---- 1. Resumen ejecutivo
  let y = 40;
  const titulo = (n: string, texto: string) => {
    doc.setTextColor(...TINTA);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(t(`${n}. ${texto}`), M, y);
    y += 3;
  };
  titulo('1', 'Resumen ejecutivo');
  const res = inf.resumen;
  const tarjetas: { label: string; valor: number; color: [number, number, number]; nota: string }[] = [
    { label: 'Total ingresos', valor: res.ingresos, color: TEAL, nota: `${res.cantidad} movimientos` },
    { label: 'Egresos operativos', valor: res.egresos, color: NARANJA, nota: 'Gastos del negocio' },
    { label: 'Retiros de socios', valor: res.retiros, color: GRIS, nota: 'No son gasto operativo' },
    { label: 'Resultado neto', valor: res.resultado, color: res.resultado < 0 ? ROJO : TINTA, nota: `Margen ${pct(res.margen)}` },
  ];
  const gap = 3;
  const cw = (W - 2 * M - gap * 3) / 4;
  tarjetas.forEach((c, i) => {
    const x = M + i * (cw + gap);
    doc.setDrawColor(...LINEA);
    doc.setLineWidth(0.3);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, y, cw, 21, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS);
    doc.text(t(c.label), x + 3, y + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...c.color);
    doc.text($(c.valor), x + 3, y + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...GRIS);
    doc.text(t(c.nota), x + 3, y + 17.5);
  });
  y += 26;
  doc.setFontSize(8.5);
  doc.setTextColor(...TINTA);
  doc.setFont('helvetica', 'bold');
  doc.text(t(`Resultado después de retiros: ${$(res.despuesDeRetiros)}`), M, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...GRIS);
  doc.setFontSize(7.5);
  const notas = [
    'Resultado neto = ingresos - egresos operativos. Los retiros de socios se informan aparte: reducen la caja, no la rentabilidad.',
  ];
  if (res.ventasEnCuotas > 0)
    notas.push(`Incluye ventas con tarjeta en cuotas por ${$(res.ventasEnCuotas)}, informadas por el total de la venta (criterio devengado).`);
  y += 4.5;
  for (const n of notas) {
    const lineas = doc.splitTextToSize(t(n), W - 2 * M) as string[];
    doc.text(lineas, M, y);
    y += lineas.length * 3.4;
  }
  y += 5;

  const tabla = {
    theme: 'grid' as const,
    margin: { left: M, right: M, top: 16, bottom: 16 },
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.8, lineColor: LINEA, lineWidth: 0.2, textColor: TINTA },
    headStyles: { fillColor: [241, 245, 249] as [number, number, number], textColor: TINTA, fontStyle: 'bold' as const },
    footStyles: { fillColor: [241, 245, 249] as [number, number, number], textColor: TINTA, fontStyle: 'bold' as const },
  };
  const der = { halign: 'right' as const };

  // ---- 2. Por unidad (UBER con sus plazas debajo, si se ven las dos)
  const filasUnidad = inf.porUnidad.flatMap((u) => [
    { ...u, nombre: etiquetaFilaUnidad(inf, u.unidad), plaza: false },
    ...(u.unidad === 'UBER' ? plazasBajoUber(inf).map((p) => ({ ...p, nombre: `   - ${SEDE_LABEL[p.sede]}`, plaza: true })) : []),
  ]);
  titulo('2', 'Comparativo por unidad de negocio');
  autoTable(doc, {
    ...tabla,
    startY: y,
    head: [['Unidad', 'Ingresos', 'Egresos operativos', 'Resultado neto', 'Retiros de socios']],
    body: filasUnidad.map((u) => [t(u.nombre), $(u.ingresos), $(u.egresos), $(u.resultado), $(u.retiros)]),
    foot: [['Total', $(inf.totalUnidades.ingresos), $(inf.totalUnidades.egresos), $(inf.totalUnidades.resultado), $(inf.totalUnidades.retiros)]],
    columnStyles: { 1: der, 2: der, 3: der, 4: der },
    didParseCell: (d) => {
      const f = filasUnidad[d.row.index];
      if (d.section !== 'body' || !f) return;
      if (d.column.index === 3 && f.resultado < 0) d.cell.styles.textColor = ROJO;
      else if (f.plaza) d.cell.styles.textColor = [71, 85, 105];
    },
  });
  y = finalY() + 9;

  // ---- 3. Por medio de pago
  titulo('3', 'Desglose por medio de pago (conciliación)');
  autoTable(doc, {
    ...tabla,
    startY: y,
    head: [['Medio de pago', 'Movs.', 'Ingresos', 'Egresos (incl. retiros)', 'Neto del período']],
    body: inf.porMedio.map((m) => [t(MEDIO_PAGO_LABEL[m.medio]), String(m.cantidad), $(m.ingresos), $(m.egresos), $(m.neto)]),
    foot: [['Total', String(inf.totalMedios.cantidad), $(inf.totalMedios.ingresos), $(inf.totalMedios.egresos), $(inf.totalMedios.neto)]],
    columnStyles: { 1: der, 2: der, 3: der, 4: der },
  });
  y = finalY() + 9;

  if (inf.traspasos.length) {
    titulo('3b', 'Movimientos entre cajas (no son ingresos ni egresos)');
    autoTable(doc, {
      ...tabla,
      startY: y,
      head: [['Fecha', 'Unidad', 'Detalle', 'Monto']],
      body: inf.traspasos.map((x) => [fechaCorta(x.fecha), x.unidad, t(x.detalle), $(x.monto)]),
      columnStyles: { 3: der },
    });
    y = finalY() + 9;
  }

  // ---- 4. Detalle cronológico
  if (y > 250) {
    doc.addPage();
    y = 20;
  }
  titulo('4', `Detalle cronológico de movimientos (${inf.detalle.length})`);
  autoTable(doc, {
    ...tabla,
    startY: y,
    styles: { ...tabla.styles, fontSize: 7, cellPadding: 1.4, overflow: 'linebreak' },
    head: [['Fecha', 'Unidad', 'Tipo', 'Categoría', 'Patente', 'Descripción', 'Medio', 'Monto']],
    body: inf.detalle.length
      ? inf.detalle.map((d) => [fechaCorta(d.fecha), d.unidad, d.tipo, t(d.categoria), d.patente, t(d.descripcion), t(d.medio), $(d.monto)])
      : [[{ content: 'Sin movimientos en el período.', colSpan: 8, styles: { halign: 'center', textColor: GRIS } }]],
    columnStyles: {
      0: { cellWidth: 16 },
      1: { cellWidth: 22 },
      2: { cellWidth: 13 },
      3: { cellWidth: 26 },
      4: { cellWidth: 15 },
      6: { cellWidth: 21 },
      7: { cellWidth: 23, halign: 'right' },
    },
    didParseCell: (d) => {
      if (d.section !== 'body' || d.column.index !== 7) return;
      const fila = inf.detalle[d.row.index];
      if (fila) d.cell.styles.textColor = fila.monto < 0 ? (fila.tipo === 'Retiro' ? GRIS : NARANJA) : TEAL;
    },
  });

  // ---- Pie en todas las páginas
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINEA);
    doc.setLineWidth(0.2);
    doc.line(M, 285, W - M, 285);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...GRIS);
    doc.text(t(`RolHer · Informe ${textoPeriodo(inf.params)} · ${unidad}`), M, 289);
    doc.text(`Página ${i} de ${paginas}`, W - M, 289, { align: 'right' });
  }

  return doc.output('blob');
}
