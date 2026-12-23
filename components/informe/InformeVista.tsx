import { Isotipo } from '@/components/Marca';
import { colorUnidad } from '@/lib/unidadesColor';
import { formatMoneda, formatMonedaCompacta } from '@/lib/format';
import { MEDIO_PAGO_LABEL } from '@/lib/types';
import { Fragment } from 'react';
import { fechaCorta, etiquetaFilaUnidad, textoPeriodo, textoUnidadInforme, type Informe } from '@/lib/informe';
import { SEDE_LABEL } from '@/lib/sedes';

const pct = (n: number | null) => (n === null ? '—' : `${(n * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`);

/** Monto completo en pantalla grande e impresión; compacto en el celular para que la tabla entre sin scroll. */
function M({ v }: { v: number }) {
  return (
    <>
      <span className="sm:hidden print:hidden">{formatMonedaCompacta(v)}</span>
      <span className="hidden sm:inline print:inline">{formatMoneda(v)}</span>
    </>
  );
}

function Titulo({ n, children }: { n: string; children: React.ReactNode }) {
  return (
    <h2 className="mb-2 mt-6 flex items-baseline gap-2 text-[15px] font-semibold text-slate-900 print:mt-5">
      <span className="tabular-nums text-slate-400">{n}.</span>
      {children}
    </h2>
  );
}

const th = 'border-b border-slate-200 bg-slate-50 px-1.5 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:px-2 sm:text-[11px]';
const td = 'border-b border-slate-100 px-1.5 py-1.5 align-top sm:px-2';
const num = 'text-right tabular-nums whitespace-nowrap';

/** Informe A4 para el contador (pantalla e impresión). Mismos datos que el PDF descargable. */
export function InformeVista({ inf }: { inf: Informe }) {
  const r = inf.resumen;
  const unidad = inf.params.unidad ? textoUnidadInforme(inf.params) : 'Todas las unidades';
  const tarjetas = [
    { label: 'Total ingresos', valor: r.ingresos, color: 'text-teal-700', nota: `${r.cantidad} movimientos` },
    { label: 'Egresos operativos', valor: r.egresos, color: 'text-orange-700', nota: 'Gastos del negocio' },
    { label: 'Retiros de socios', valor: r.retiros, color: 'text-slate-700', nota: 'No son gasto operativo' },
    { label: 'Resultado neto', valor: r.resultado, color: r.resultado < 0 ? 'text-rose-600' : 'text-slate-900', nota: `Margen ${pct(r.margen)}` },
  ];

  return (
    <article className="informe-hoja mx-auto w-full max-w-[210mm] bg-white text-[13px] text-slate-800 shadow-card print:max-w-none print:shadow-none sm:rounded-2xl sm:border sm:border-slate-200/80">
      <header className="flex flex-col gap-3 bg-slate-900 px-5 py-4 text-white sm:flex-row sm:items-center sm:justify-between sm:rounded-t-2xl print:flex-row print:items-center print:justify-between print:rounded-none">
        <div className="flex items-center gap-3">
          <Isotipo className="h-11 w-11" />
          <div className="leading-tight">
            <p className="text-lg font-bold tracking-tight">RolHer</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Gestión Financiera &amp; Flota</p>
          </div>
        </div>
        <div className="text-sm sm:text-right print:text-right">
          <p className="font-semibold">Informe para el contador</p>
          <p className="text-slate-300">Período auditado: {textoPeriodo(inf.params)}</p>
          <p className="text-slate-300">
            Unidad: {unidad} · Emitido el {fechaCorta(inf.emitido)}
          </p>
        </div>
      </header>

      <div className="px-4 pb-6 sm:px-6 print:px-0">
        <Titulo n="1">Resumen ejecutivo</Titulo>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
          {tarjetas.map((c) => (
            <div key={c.label} className="min-w-0 rounded-xl border border-slate-200/80 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{c.label}</p>
              <p className={`mt-0.5 truncate text-base font-semibold tabular-nums ${c.color}`}>{formatMoneda(c.valor)}</p>
              <p className="text-[11px] text-slate-500">{c.nota}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-sm font-semibold text-slate-900">
          Resultado después de retiros: <span className="tabular-nums">{formatMoneda(r.despuesDeRetiros)}</span>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Resultado neto = ingresos − egresos operativos. Los retiros de socios se informan aparte: reducen la caja, no la rentabilidad.
          {r.ventasEnCuotas > 0 &&
            ` Incluye ventas con tarjeta en cuotas por ${formatMoneda(r.ventasEnCuotas)}, informadas por el total de la venta (criterio devengado).`}
        </p>

        <Titulo n="2">Comparativo por unidad de negocio</Titulo>
        <div>
          <table className="w-full border-collapse text-[11px] sm:text-[13px]">
            <thead>
              <tr>
                <th className={th}>Unidad</th>
                <th className={`${th} text-right`}>Ingresos</th>
                <th className={`${th} text-right`}>Egresos op.</th>
                <th className={`${th} text-right`}>Resultado</th>
                <th className={`${th} text-right`}>Retiros socios</th>
              </tr>
            </thead>
            <tbody>
              {inf.porUnidad.map((u) => (
                <Fragment key={u.unidad}>
                <tr>
                  <td className={td}>
                    <span className="flex items-center gap-1.5 font-medium sm:gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-sm sm:h-2.5 sm:w-2.5" style={{ background: colorUnidad(u.unidad) }} aria-hidden />
                      {etiquetaFilaUnidad(inf, u.unidad)}
                    </span>
                  </td>
                  <td className={`${td} ${num}`}><M v={u.ingresos} /></td>
                  <td className={`${td} ${num}`}><M v={u.egresos} /></td>
                  <td className={`${td} ${num} font-semibold ${u.resultado < 0 ? 'text-rose-600' : ''}`}><M v={u.resultado} /></td>
                  <td className={`${td} ${num}`}><M v={u.retiros} /></td>
                </tr>
                {u.unidad === 'UBER' &&
                  inf.porPlaza.length > 1 &&
                  inf.porPlaza.map((p) => (
                    <tr key={p.sede} className="text-slate-600">
                      <td className={`${td} pl-5 sm:pl-7`}>↳ {SEDE_LABEL[p.sede]}</td>
                      <td className={`${td} ${num}`}><M v={p.ingresos} /></td>
                      <td className={`${td} ${num}`}><M v={p.egresos} /></td>
                      <td className={`${td} ${num} ${p.resultado < 0 ? 'text-rose-600' : ''}`}><M v={p.resultado} /></td>
                      <td className={`${td} ${num}`}><M v={p.retiros} /></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="px-2 py-1.5">Total</td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalUnidades.ingresos} /></td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalUnidades.egresos} /></td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalUnidades.resultado} /></td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalUnidades.retiros} /></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <Titulo n="3">Desglose por medio de pago (conciliación)</Titulo>
        <div>
          <table className="w-full border-collapse text-[12px] sm:text-[13px]">
            <thead>
              <tr>
                <th className={th}>Medio</th>
                <th className={`${th} text-right`}>Movs.</th>
                <th className={`${th} text-right`}>Ingresos</th>
                <th className={`${th} text-right`}>Egresos*</th>
                <th className={`${th} text-right`}>Neto</th>
              </tr>
            </thead>
            <tbody>
              {inf.porMedio.map((m) => (
                <tr key={m.medio}>
                  <td className={`${td} font-medium`}>{MEDIO_PAGO_LABEL[m.medio]}</td>
                  <td className={`${td} ${num}`}>{m.cantidad}</td>
                  <td className={`${td} ${num}`}><M v={m.ingresos} /></td>
                  <td className={`${td} ${num}`}><M v={m.egresos} /></td>
                  <td className={`${td} ${num} font-semibold ${m.neto < 0 ? 'text-rose-600' : ''}`}><M v={m.neto} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="px-2 py-1.5">Total</td>
                <td className={`px-2 py-1.5 ${num}`}>{inf.totalMedios.cantidad}</td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalMedios.ingresos} /></td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalMedios.egresos} /></td>
                <td className={`px-2 py-1.5 ${num}`}><M v={inf.totalMedios.neto} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-1 text-xs text-slate-500">* Incluye retiros de socios: es todo lo que salió por cada medio.</p>

        {inf.traspasos.length > 0 && (
          <>
            <h3 className="mb-1.5 mt-4 text-sm font-semibold text-slate-900">Movimientos entre cajas (no son ingresos ni egresos)</h3>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 text-sm">
              {inf.traspasos.map((x, i) => (
                <li key={i} className="flex items-start justify-between gap-3 px-2.5 py-1.5">
                  <span className="min-w-0">
                    <span className="tabular-nums text-slate-500">{fechaCorta(x.fecha)}</span> · {x.unidad} · {x.detalle}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{formatMoneda(x.monto)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <Titulo n="4">Detalle cronológico de movimientos ({inf.detalle.length})</Titulo>
        {inf.detalle.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">Sin movimientos en el período.</p>
        ) : (
          <>
            {/* Celular: tarjetas compactas (la tabla de 8 columnas no entra en 375px) */}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 sm:hidden print:hidden">
              {inf.detalle.map((d) => (
                <li key={d.id} className="px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 font-medium text-slate-900">{d.categoria}</span>
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${d.monto >= 0 ? 'text-teal-700' : d.tipo === 'Retiro' ? 'text-slate-600' : 'text-orange-700'}`}
                    >
                      {formatMoneda(d.monto)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {fechaCorta(d.fecha)} · {d.unidad} · {d.medio}
                    {d.patente && ` · ${d.patente}`}
                  </p>
                  {d.descripcion && <p className="text-xs text-slate-600">{d.descripcion}</p>}
                </li>
              ))}
            </ul>
            <table className="hidden w-full border-collapse text-[12px] sm:table print:table print:text-[10px]">
              <thead>
                <tr>
                  <th className={th}>Fecha</th>
                  <th className={th}>Unidad</th>
                  <th className={th}>Tipo</th>
                  <th className={th}>Categoría</th>
                  <th className={th}>Patente</th>
                  <th className={th}>Descripción</th>
                  <th className={th}>Medio</th>
                  <th className={`${th} text-right`}>Monto</th>
                </tr>
              </thead>
              <tbody>
                {inf.detalle.map((d) => (
                  <tr key={d.id} className="break-inside-avoid">
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{fechaCorta(d.fecha)}</td>
                    <td className={td}>{d.unidad}</td>
                    <td className={td}>{d.tipo}</td>
                    <td className={td}>{d.categoria}</td>
                    <td className={`${td} whitespace-nowrap font-mono text-[11px]`}>{d.patente}</td>
                    <td className={`${td} text-slate-600`}>{d.descripcion}</td>
                    <td className={td}>{d.medio}</td>
                    <td
                      className={`${td} ${num} font-medium ${d.monto >= 0 ? 'text-teal-700' : d.tipo === 'Retiro' ? 'text-slate-600' : 'text-orange-700'}`}
                    >
                      {formatMoneda(d.monto)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </article>
  );
}
