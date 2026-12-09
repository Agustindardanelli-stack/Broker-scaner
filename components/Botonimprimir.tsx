'use client';
import type { Orden } from '@/lib/types';
import { fDate, plural, segsDe } from '@/lib/utils';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

function papelito(o: Orden) {
  const segs = segsDe(o);
  return `<section class="papel">
    <p><b>FECHA:</b> ${esc(fDate(o.fecha))} – <b>VENDEDORA:</b> ${esc(o.vendedora)}</p>
    <p><b>NOMBRE Y APELLIDO:</b> ${esc(o.cliente)}</p>
    <p class="ped"><b><u>PEDIDO:</u></b></p>
    <ul>${(o.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
    <p class="env"><b>-${esc(o.envio)}- ${esc(plural(o.bultos, 'BULTO', 'BULTOS'))}</b></p>
    ${o.notas?.trim() ? `<p class="nota"><b>NOTA: ${esc(o.notas.trim())}</b></p>` : ''}
    ${segs.length ? `<p class="seg">SEGUIMIENTO: ${segs.map(esc).join('  ·  ')}</p>` : ''}
  </section>`;
}

/** Abre una ventana con los papelitos (uno debajo del otro, sin cortarse entre hojas) y la manda a imprimir.
 *  Devuelve true si la ventana se abrió (para marcarlos como impresos). */
export function imprimirPedidos(ords: Orden[]): boolean {
  if (!ords.length) return false;
  const w = window.open('', '_blank', 'width=820,height=640');
  if (!w) { alert('El navegador bloqueó la ventana. Permití las ventanas emergentes para este sitio.'); return false; }
  const titulo = ords.length === 1 ? `Pedido ${esc(ords[0].cliente)}` : `${ords.length} pedidos`;
  w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${titulo}</title>
    <style>
      @page { size: A4; margin: 10mm; }
      body { margin: 0; font-family: Calibri, Carlito, Arial, sans-serif; color: #000; }
      .papel { font-size: 14pt; line-height: 1.35; text-transform: uppercase; padding: 6mm 4mm 7mm; border-bottom: 1px dashed #000;
               break-inside: avoid; page-break-inside: avoid; }
      .papel p { margin: 0 0 2mm; }
      .papel .ped { margin-top: 3mm; }
      .papel ul { margin: 0 0 3mm; padding-left: 8mm; }
      .papel li { margin: 1mm 0; }
      .papel .env { margin-top: 3mm; font-size: 15pt; }
      .papel .nota { margin-top: 2mm; font-size: 14pt; }
      .papel .seg { font-family: Consolas, monospace; font-size: 11pt; }
    </style></head><body>${ords.map(papelito).join('')}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); w.close(); }, 300);
  return true;
}

export default function BotonImprimir({ o, texto = 'Imprimir', onImpreso }: { o: Orden; texto?: string; onImpreso?: (ords: Orden[]) => void }) {
  return <button type="button" onClick={() => { if (imprimirPedidos([o])) onImpreso?.([o]); }}>{texto}</button>;
}
