'use client';

import { useState, type ReactNode } from 'react';
import {
  Moon,
  ArrowLeftRight,
  CalendarDays,
  Car,
  ChevronDown,
  CreditCard,
  FileText,
  LayoutDashboard,
  PlusCircle,
  Tags,
  type LucideIcon,
} from 'lucide-react';
import { Sheet } from '@/components/Sheet';

interface Seccion {
  id: string;
  icon: LucideIcon;
  titulo: string;
  resumen: string;
  pasos: ReactNode[];
  tip?: ReactNode;
}

const SECCIONES: Seccion[] = [
  {
    id: 'carga',
    icon: PlusCircle,
    titulo: 'Cargar un ingreso o un gasto',
    resumen: 'En 20 segundos, desde el celular.',
    pasos: [
      <>Tocá <b>Carga</b> en la barra de abajo (o “Nueva carga” en el Dashboard).</>,
      <>Elegí <b>Ingreso</b> o <b>Egreso</b> arriba de todo.</>,
      <>Completá unidad, fecha, categoría y monto. El monto se escribe como quieras: <b>15000</b> o <b>15.000,50</b>.</>,
      <>Elegí el medio de pago: <b>efectivo</b>, <b>transferencia</b>, <b>Mercado Pago</b> o <b>tarjeta</b>. Si es tarjeta en 3 o 6 cuotas, el plan de cobro se arma solo.</>,
      <>Si la unidad es <b>UBER</b>, elegí la plaza: <b>Tucumán</b> (viene marcada) o <b>Salta</b>.</>,
      <>Tocá <b>Guardar</b>. Unidad, plaza, fecha y tipo quedan puestos para cargar el siguiente más rápido.</>,
    ],
    tip: (
      <>
        <b>¿Cuándo vincular patente?</b> Siempre que el gasto sea de un auto puntual (nafta, GNC, service, lavado) y en los
        ingresos de UBER o TRY de ese auto. Así la ficha de Flota muestra cuánto gana o pierde cada vehículo. Los gastos de
        ESTRUCTURA (contador, impuestos generales) nunca llevan patente.
        <br />
        <b>¿Un socio se lleva plata?</b> Cargalo como egreso con la categoría <b>Retiro de socio</b>. No cuenta como gasto del
        negocio (la rentabilidad no baja), pero sí descuenta de la caja y el contador lo ve por separado.
      </>
    ),
  },
  {
    id: 'categorias',
    icon: Tags,
    titulo: 'Categorías propias',
    resumen: 'Agregá “GNC”, “Lavado”, “Ropa blanca”…',
    pasos: [
      <>En <b>Carga</b>, tocá <b>Gestionar categorías</b>.</>,
      <>Elegí si es de <b>ingresos</b> o de <b>egresos</b>, escribí el nombre y tocá <b>Agregar</b>. Todo el equipo la ve al instante.</>,
      <>Si una categoría ya no se usa, tocá <b>Archivar</b>: deja de aparecer al cargar, pero los movimientos viejos la conservan.</>,
    ],
  },
  {
    id: 'cajas',
    icon: ArrowLeftRight,
    titulo: 'Movimientos entre cajas',
    resumen: 'Depositar efectivo, retirar del banco.',
    pasos: [
      <>La plata disponible se separa en <b>Efectivo</b> (billetes en mano), <b>Digital</b> (banco + Mercado Pago) y <b>Tarjeta</b> (liquidaciones).</>,
      <>Cuando depositás efectivo en el banco o sacás plata del cajero, tocá <b>Movimiento entre cajas</b> (en el Dashboard o en Carga).</>,
      <>Elegí de qué caja sale, a cuál entra y el monto. Ej.: <b>Efectivo → Digital</b> por $ 400.000.</>,
    ],
    tip: (
      <>
        Un traspaso <b>no es ingreso ni gasto</b>: no cambia el resultado ni la rentabilidad, solo dónde está la plata. La
        caja real total queda igual.
      </>
    ),
  },
  {
    id: 'cuotas',
    icon: CreditCard,
    titulo: 'Cobrar cuotas y revisar la flota',
    resumen: 'Semáforo de cuotas y alertas de VTV y seguro.',
    pasos: [
      <>En <b>Cuotas</b> ves todas las ventas en cuotas con un semáforo: <b>rojo</b> vencidas, <b>ámbar</b> vencen en 7 días, <b>verde</b> al día.</>,
      <>Cuando la tarjeta te liquida una cuota, tocá <b>Marcar cobrada</b>. Recién ahí esa plata suma a la caja real.</>,
      <>En <b>Flota</b> cada auto muestra alertas de <b>VTV</b>, <b>seguro</b> y <b>service</b> por vencer, y su resultado neto.</>,
      <>Para encontrar un auto, escribí parte de la <b>patente</b> (sin importar espacios ni guiones: <b>ab123</b> encuentra AB 123 CD), la marca o el modelo. Lo mismo funciona al elegir la patente en Carga, al editar y en los filtros.</>,
    ],
  },
  {
    id: 'dashboard',
    icon: LayoutDashboard,
    titulo: 'Leer el Dashboard',
    resumen: 'Qué significa cada número.',
    pasos: [
      <><b>Caja real disponible</b>: la plata que efectivamente hay (cobros − pagos). Las cuotas no cobradas no cuentan.</>,
      <><b>Ingresos, Egresos y Resultado</b> son del período elegido arriba (este mes, mes anterior, 90 días o todo). La flechita compara con el período anterior; si no hay con qué comparar, ves el promedio por día.</>,
      <><b>Participación por unidad</b> muestra qué parte de lo que entra aporta cada negocio y su neto.</>,
      <><b>Proyección de reservas</b> reparte la ganancia del mes: fondo para los autos, reserva para impuestos y lo que se puede distribuir.</>,
      <>Con <b>Imprimir / PDF</b> sacás una hoja A4 para la reunión de socios.</>,
    ],
  },
  {
    id: 'informes',
    icon: FileText,
    titulo: 'Informe para el contador',
    resumen: 'PDF del mes o de un período, listo para mandar.',
    pasos: [
      <>Tocá <b>Informes / Contador</b> en el Dashboard o en Movimientos.</>,
      <>Elegí <b>Este mes</b>, <b>Mes anterior</b> o un <b>rango</b> con fecha desde y hasta, y la unidad (o todas).</>,
      <>Tocá <b>Descargar informe PDF</b>: trae el resumen (con los retiros de socios aparte), el comparativo por unidad, los totales por medio de pago y el detalle de cada movimiento.</>,
      <>Si el contador prefiere planilla, tocá <b>Excel / CSV del período</b>. Con <b>Ver e imprimir</b> lo ves en pantalla antes de imprimirlo.</>,
    ],
  },
  {
    id: 'almanaque',
    icon: CalendarDays,
    titulo: 'Almanaque y filtros de Movimientos',
    resumen: 'Encontrar cualquier movimiento.',
    pasos: [
      <>En <b>Movimientos</b> elegí la vista <b>Lista</b> o <b>Almanaque</b>.</>,
      <>En el almanaque cada día tiene puntitos: <b>verde</b> si entró plata y <b>naranja</b> si salió. Tocá un día para ver el resumen y sus movimientos, o cargar uno en esa fecha.</>,
      <>Con <b>UBER</b> elegida aparece <b>Total · Tucumán · Salta</b> para ver las dos plazas juntas o cada una por separado.</>,
      <>Los filtros (unidad, tipo, medio de pago, categoría, patente y búsqueda) valen para las dos vistas. <b>Exportar CSV</b> descarga exactamente lo filtrado.</>,
      <>Tocá cualquier movimiento para ver quién lo cargó, editarlo o eliminarlo.</>,
    ],
  },
  {
    id: 'tema',
    icon: Moon,
    titulo: 'Modo claro y modo oscuro',
    resumen: 'Para trabajar de día o de noche.',
    pasos: [
      <>Tocá el <b>sol</b> o la <b>luna</b> en la barra de arriba para alternar entre <b>Modo Claro</b> y <b>Modo Oscuro</b>.</>,
      <>La elección queda guardada <b>en ese celular o computadora</b>: cada dispositivo recuerda la suya. Siempre arranca en claro la primera vez.</>,
      <>Vale para RolHer y para GEA Suites. Solo cambia los colores: los datos son exactamente los mismos.</>,
    ],
  },
];

function Bloque({ s, abierto, onToggle, n }: { s: Seccion; abierto: boolean; onToggle: () => void; n: number }) {
  const Icon = s.icon;
  return (
    <li className="overflow-hidden rounded-xl border border-slate-200/80 bg-white/70">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={abierto}
        aria-controls={`guia-${s.id}`}
        className="flex min-h-[56px] w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-slate-50"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-900 text-white">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-slate-900">
            <span className="mr-1.5 tabular-nums text-slate-400">{n}.</span>
            {s.titulo}
          </span>
          <span className="block text-sm text-slate-500">{s.resumen}</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {abierto && (
        <div id={`guia-${s.id}`} className="border-t border-slate-100 px-4 pb-4 pt-3">
          <ol className="space-y-2.5">
            {s.pasos.map((p, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-slate-700">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-teal-50 text-xs font-semibold tabular-nums text-teal-700">
                  {i + 1}
                </span>
                <span className="min-w-0">{p}</span>
              </li>
            ))}
          </ol>
          {s.tip && (
            <p className="mt-3 rounded-lg border border-teal-100 bg-teal-50/60 px-3 py-2.5 text-sm leading-relaxed text-slate-700">{s.tip}</p>
          )}
        </div>
      )}
    </li>
  );
}

/** Manual de uso en lenguaje cotidiano, para socios y encargados. */
export function Guia({ abierto, onClose }: { abierto: boolean; onClose: () => void }) {
  const [activa, setActiva] = useState<string | null>('carga');
  return (
    <Sheet abierto={abierto} onClose={onClose} titulo="Guía de uso" ancho="2xl">
      <p className="mb-4 text-sm text-slate-500">Todo lo que necesitás para el día a día, paso a paso. Tocá un tema para abrirlo.</p>
      <ul className="space-y-2.5">
        {SECCIONES.map((s, i) => (
          <Bloque key={s.id} s={s} n={i + 1} abierto={activa === s.id} onToggle={() => setActiva((a) => (a === s.id ? null : s.id))} />
        ))}
      </ul>
      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
        <Car className="h-4 w-4 shrink-0" aria-hidden />
        ¿Algo no cierra? Todo cambio queda registrado con usuario y fecha en la auditoría.
      </p>
    </Sheet>
  );
}
