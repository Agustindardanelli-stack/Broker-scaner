import { separarCelular } from './andreani';
import type { Orden } from './types';
import { esAndreani, segsDe } from './utils';

/** "JOSE BRICEÑO" → "Jose" */
const primerNombre = (cliente: string) => {
  const n = (cliente || '').trim().split(/\s+/)[0] || '';
  return n ? n[0].toUpperCase() + n.slice(1).toLowerCase() : '';
};

/** Número para wa.me: 549 + código de área + número (sin 0 ni 15). null si no se entiende. */
export function celularWa(tel?: string | null): string | null {
  const c = separarCelular(tel || '');
  return c ? `549${c.cod}${c.num}` : null;
}

/** Mensaje para el cliente con el seguimiento del pedido */
export function mensajeSeguimiento(o: Orden): string {
  const codigos = segsDe(o);
  const nombre = primerNombre(o.cliente);
  const transporte = esAndreani(o.envio) ? 'Andreani' : o.envio;
  return [
    `¡Hola${nombre ? ' ' + nombre : ''}! 👋 Te escribimos de Broker.`,
    `Tu pedido ya salió por ${transporte} 📦`,
    codigos.length === 1 ? `Número de seguimiento: ${codigos[0]}` : `Números de seguimiento:\n${codigos.join('\n')}`,
    esAndreani(o.envio) ? 'Lo podés seguir en https://www.andreani.com ingresando el número.' : '',
    '¡Gracias por tu compra!',
  ].filter(Boolean).join('\n');
}

/** Link que abre WhatsApp con el mensaje listo. Sin celular, WhatsApp pide elegir el contacto. */
export function linkWhatsApp(o: Orden): string {
  const num = celularWa(o.telefono);
  return `https://wa.me/${num || ''}?text=${encodeURIComponent(mensajeSeguimiento(o))}`;
}
