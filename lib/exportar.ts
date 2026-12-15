'use client';

/**
 * Entrega un archivo al usuario. En celulares con hoja de compartir (iOS/Android)
 * abre "Compartir" para mandarlo directo por WhatsApp o mail; si no, lo descarga.
 */
export async function entregarArchivo(
  contenido: string | Blob,
  nombre: string,
  tipo = 'text/csv;charset=utf-8',
): Promise<'compartido' | 'descargado' | 'cancelado'> {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo });

  const tactil = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  if (tactil && typeof navigator.canShare === 'function') {
    const archivo = new File([blob], nombre, { type: tipo });
    if (navigator.canShare({ files: [archivo] })) {
      try {
        await navigator.share({ files: [archivo], title: nombre });
        return 'compartido';
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado';
        // Cualquier otro error: se cae a la descarga clásica.
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'descargado';
}
