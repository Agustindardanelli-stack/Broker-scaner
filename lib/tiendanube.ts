/**
 * Tiendanube → filas para el Excel de Andreani (solo servidor).
 * Docs: https://tiendanube.github.io/api-documentation/resources/order
 */
import 'server-only';
import type { FilaEnvio } from './andreani';

const API = 'https://api.tiendanube.com/v1';
export const UA = process.env.TN_USER_AGENT || 'Broker Pedidos';

export type TnCred = { access_token: string; store_id: string };

type TnDir = { name?: string; address?: string; number?: string; floor?: string; locality?: string; city?: string;
  province?: string; zipcode?: string; phone?: string };
type TnOrden = {
  id: number; number: number; storefront?: string; note?: string | null;
  contact_name?: string; contact_email?: string; contact_phone?: string; contact_identification?: string;
  customer?: { name?: string; email?: string; phone?: string; identification?: string };
  shipping_address?: TnDir;
  shipping_option?: string | { name?: string }; shipping_pickup_type?: string;
  products?: { name?: string; quantity?: number | string; variant_values?: string[] }[];
};

const s = (v: unknown) => (v == null ? '' : String(v)).trim();

/** "Juan Pablo Pérez" → nombre "Juan Pablo"?  Andreani pide nombre y apellido: el último va de apellido */
function partirNombre(completo: string): [string, string] {
  const p = completo.replace(/\s+/g, ' ').trim().split(' ');
  if (p.length < 2) return [p[0] || '', ''];
  return [p.slice(0, -1).join(' '), p[p.length - 1]];
}

/** Un pedido → una fila por producto (cantidad = bultos). null si no va por Andreani. */
export function filasDeOrden(o: TnOrden): FilaEnvio[] | null {
  if (o.storefront === 'meli') return null; // viene de Mercado Libre: se trae por la otra API
  const opcion = typeof o.shipping_option === 'string' ? o.shipping_option : s(o.shipping_option?.name);
  const andreani = /andreani/i.test(opcion);
  if (o.shipping_pickup_type === 'pickup' && !andreani) return null; // retira en el local
  const dir = o.shipping_address || {};
  const [nombre, apellido] = partirNombre(s(dir.name) || s(o.customer?.name) || s(o.contact_name));
  const base = {
    origen: 'TN' as const, pedido: `TN-${o.number}`,
    tipo: (/sucursal/i.test(opcion) ? 'sucursal' : 'domicilio') as FilaEnvio['tipo'],
    paquete: '', nombre, apellido,
    doc: s(o.customer?.identification) || s(o.contact_identification),
    email: s(o.customer?.email) || s(o.contact_email),
    tel: s(dir.phone) || s(o.customer?.phone) || s(o.contact_phone),
    calle: s(dir.address), numero: s(dir.number), piso: s(dir.floor), depto: '',
    cp: s(dir.zipcode), localidad: s(dir.city) || s(dir.locality), provincia: s(dir.province),
    destino: '', sucursal: '', obs: s(o.note), exportar: true,
  };
  const prods = (o.products || []).filter((p) => s(p.name));
  if (!prods.length) return [{ ...base, id: `TN-${o.id}-0`, bultos: 1, producto: '' }];
  return prods.map((p, i) => {
    const cant = Math.max(1, Math.round(Number(p.quantity) || 1));
    const variante = (p.variant_values || []).filter(Boolean).join(' ');
    return { ...base, id: `TN-${o.id}-${i}`, bultos: cant, producto: `${cant} ${s(p.name)}${variante && !s(p.name).includes(variante) ? ' – ' + variante : ''}` };
  });
}

/** Pedidos pagados y sin empaquetar desde una fecha (YYYY-MM-DD) */
export async function traerPedidos(cred: TnCred, desde: string): Promise<FilaEnvio[]> {
  const filas: FilaEnvio[] = [];
  for (let page = 1; page <= 20; page++) {
    const q = new URLSearchParams({ payment_status: 'paid', shipping_status: 'unpacked', per_page: '200', page: String(page) });
    if (desde) q.set('created_at_min', new Date(desde + 'T00:00:00-03:00').toISOString());
    const r = await fetch(`${API}/${cred.store_id}/orders?${q}`, {
      headers: { Authentication: `bearer ${cred.access_token}`, 'User-Agent': UA },
      cache: 'no-store',
    });
    if (r.status === 404) break; // Tiendanube responde 404 cuando no hay más páginas
    if (r.status === 401) throw new Error('Tiendanube rechazó la clave: volvé a conectar la tienda');
    if (!r.ok) throw new Error(`Tiendanube respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const ords = (await r.json()) as TnOrden[];
    for (const o of ords) filas.push(...(filasDeOrden(o) || []));
    if (ords.length < 200) break;
  }
  return filas;
}
