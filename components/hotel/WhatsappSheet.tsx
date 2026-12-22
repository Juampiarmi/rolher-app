'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { textoWhatsapp, type DiaRefuerzo, type ModoWhatsapp, type Mucama, type TurnoAsignado } from '@/lib/hotelTurnos';

async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Respaldo para navegadores sin Clipboard API (o sin permiso).
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Arma el texto de la semana para el grupo de WhatsApp, por día o por mucama. */
export function WhatsappSheet({
  abierto,
  lunes,
  mucamas,
  turnos,
  refuerzos,
  onClose,
}: {
  abierto: boolean;
  lunes: string;
  mucamas: readonly Mucama[];
  turnos: Map<string, TurnoAsignado>;
  refuerzos: readonly DiaRefuerzo[];
  onClose: () => void;
}) {
  const [modo, setModo] = useState<ModoWhatsapp>('DIA');
  const [copiado, setCopiado] = useState<boolean | null>(null);
  const texto = useMemo(() => textoWhatsapp(lunes, mucamas, turnos, modo, refuerzos), [lunes, mucamas, turnos, modo, refuerzos]);

  useEffect(() => setCopiado(null), [texto, abierto]);

  return (
    <Sheet abierto={abierto} onClose={onClose} titulo="Copiar semana para WhatsApp">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Ordenar por">
          {(
            [
              ['DIA', 'Por día'],
              ['MUCAMA', 'Por mucama'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={modo === v}
              onClick={() => setModo(v)}
              className={`h-12 rounded-xl border text-base font-semibold transition ${
                modo === v ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <pre
          className="max-h-[45dvh] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200/80 bg-white p-3.5 font-sans text-sm leading-relaxed text-slate-800"
          aria-label="Vista previa del mensaje"
        >
          {texto}
        </pre>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void copiar(texto).then(setCopiado)}
            className={`btn-primary ${copiado ? 'animate-[gea-pulso_.9s_ease-out]' : ''}`}
          >
            {copiado ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
            {copiado ? 'Copiado' : 'Copiar texto'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
          >
            <MessageCircle className="h-5 w-5" aria-hidden /> Abrir WhatsApp
          </a>
        </div>
        <p className="text-sm text-slate-600" role="status">
          {copiado === true
            ? 'Listo: pegalo en el grupo de trabajo.'
            : copiado === false
              ? 'No se pudo copiar automáticamente: mantené apretado el texto de arriba para copiarlo.'
              : 'Los *asteriscos* se ven en negrita en WhatsApp.'}
        </p>
      </div>
    </Sheet>
  );
}
