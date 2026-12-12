'use client';

import { Card, PageHeader } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { MovimientoFormulario } from '@/components/movimientos/MovimientoFormulario';
import { fetchVehiculos, insertMovimiento } from '@/lib/data';
import { formatMoneda } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { formVacio } from '@/lib/validation';

export default function CargaPage() {
  const vehiculos = useAsync(fetchVehiculos);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Carga rápida" subtitle="Registrá un ingreso o egreso en segundos" />
      <ConfigBanner />

      <Card className="p-4 sm:p-6">
        <MovimientoFormulario
          inicial={formVacio()}
          vehiculos={vehiculos.data ?? []}
          vehiculosCargando={vehiculos.cargando}
          vehiculosError={vehiculos.error}
          onGuardar={async (payload) => (await insertMovimiento(payload)).error}
          mensajeExito={(p) =>
            `${p.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'} de ${formatMoneda(p.monto)} guardado en ${p.unidad}` +
            (p.cuotas > 1 ? ` · plan de ${p.cuotas} cuotas generado.` : '.')
          }
          // Se conservan unidad, fecha y tipo para agilizar cargas sucesivas.
          trasGuardar={(f) => ({ ...formVacio(), unidad: f.unidad, fecha: f.fecha, tipo: f.tipo })}
        />
      </Card>
    </div>
  );
}
