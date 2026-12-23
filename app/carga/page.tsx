'use client';

import { etiquetaUnidadMovimiento } from '@/lib/sedes';
import { useEffect, useState } from 'react';
import { ArrowLeftRight, Tags } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { MovimientoFormulario } from '@/components/movimientos/MovimientoFormulario';
import { GestorCategorias } from '@/components/categorias/GestorCategorias';
import { TraspasoSheet } from '@/components/cajas/TraspasoSheet';
import { fetchVehiculos, insertMovimiento } from '@/lib/data';
import { formatMoneda, parseISODate } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { formVacio, type MovimientoForm } from '@/lib/validation';

/** `/carga?fecha=YYYY-MM-DD` (desde el Almanaque) precarga la fecha. */
function inicialDesdeUrl(): MovimientoForm {
  const base = formVacio();
  const fecha = new URLSearchParams(window.location.search).get('fecha');
  return fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && parseISODate(fecha) ? { ...base, fecha } : base;
}

export default function CargaPage() {
  const vehiculos = useAsync(fetchVehiculos);
  const [inicial, setInicial] = useState<MovimientoForm>(formVacio);
  const [version, setVersion] = useState(0);
  const [categorias, setCategorias] = useState(false);
  const [cajas, setCajas] = useState(false);

  useEffect(() => {
    const desdeUrl = inicialDesdeUrl();
    if (desdeUrl.fecha !== formVacio().fecha) {
      setInicial(desdeUrl);
      setVersion((v) => v + 1);
    }
  }, []);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Carga rápida"
        subtitle="Registrá un ingreso o egreso en segundos"
        action={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => setCategorias(true)} className="btn-secondary h-11 px-3 text-sm">
              <Tags className="h-4 w-4" aria-hidden /> Gestionar categorías
            </button>
            <button type="button" onClick={() => setCajas(true)} className="btn-secondary h-11 px-3 text-sm">
              <ArrowLeftRight className="h-4 w-4" aria-hidden /> Entre cajas
            </button>
          </div>
        }
      />
      <ConfigBanner />

      <Card className="p-4 sm:p-6">
        <MovimientoFormulario
          key={version}
          inicial={inicial}
          vehiculos={vehiculos.data ?? []}
          vehiculosCargando={vehiculos.cargando}
          vehiculosError={vehiculos.error}
          onGuardar={async (payload) => (await insertMovimiento(payload)).error}
          mensajeExito={(p) =>
            `${p.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'} de ${formatMoneda(p.monto)} guardado en ${etiquetaUnidadMovimiento(p)}` +
            (p.cuotas > 1 ? ` · plan de ${p.cuotas} cuotas generado.` : '.')
          }
          // Se conservan unidad, fecha y tipo para agilizar cargas sucesivas.
          trasGuardar={(f) => ({ ...formVacio(), unidad: f.unidad, sede: f.sede, fecha: f.fecha, tipo: f.tipo })}
        />
      </Card>

      <GestorCategorias abierto={categorias} onClose={() => setCategorias(false)} />
      <TraspasoSheet abierto={cajas} onClose={() => setCajas(false)} />
    </div>
  );
}
