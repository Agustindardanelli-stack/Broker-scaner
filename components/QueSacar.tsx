'use client';
import { useMemo, useState } from 'react';
import type { Orden } from '@/lib/types';
import { copiar, fDate, hoy, plural } from '@/lib/utils';

/** "2 KIT REVESTIK PISOS X 30KG, COLOR – CAFÉ IRLANDES – 2166" → [2, "KIT REVESTIK PISOS X 30KG, COLOR – CAFÉ IRLANDES – 2166"].
 *  Se agrupa por el texto completo (con color): para sacar de la estantería importa el color exacto. */
function leer(item: string): [number, string] {
  const t = item.trim().replace(/\s+/g, ' ');
  const m = t.match(/^(\d{1,3})\s*[xX]?\s+(.+)$/);
  return m ? [Math.max(1, parseInt(m[1])), m[2].trim()] : [1, t];
}

type Fila = { producto: string; cant: number; pedidos: { id: string; cliente: string; cant: number }[] };

export function sumarProductos(ords: Orden[]): Fila[] {
  const m = new Map<string, Fila>();
  for (const o of ords) for (const it of o.items || []) {
    const [cant, producto] = leer(it);
    if (!producto) continue;
    const k = producto.toUpperCase();
    const f = m.get(k) || { producto, cant: 0, pedidos: [] };
    f.cant += cant;
    f.pedidos.push({ id: o.id, cliente: o.cliente, cant });
    m.set(k, f);
  }
  return Array.from(m.values()).sort((a, b) => b.cant - a.cant || a.producto.localeCompare(b.producto));
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** Todo lo que hay que sacar de la estantería para los pedidos por preparar, sumado por producto */
export default function QueSacar({ ordenes, onVer }: { ordenes: Orden[]; onVer: (id: string) => void }) {
  const filas = useMemo(() => sumarProductos(ordenes), [ordenes]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const total = filas.reduce((s, f) => s + f.cant, 0);

  const texto = () => [
    `QUÉ SACAR · ${fDate(hoy())} · ${plural(ordenes.length, 'pedido', 'pedidos')}`,
    ...filas.map((f) => `${f.cant}\t${f.producto}`),
  ].join('\n');

  const imprimir = () => {
    const w = window.open('', '_blank', 'width=820,height=640');
    if (!w) { alert('El navegador bloqueó la ventana. Permití las ventanas emergentes para este sitio.'); return; }
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Qué sacar ${esc(fDate(hoy()))}</title>
      <style>
        @page { size: A4; margin: 12mm; }
        body { font-family: Calibri, Carlito, Arial, sans-serif; color: #000; }
        h1 { font-size: 18pt; margin: 0 0 2mm; } p { margin: 0 0 5mm; font-size: 11pt; }
        table { width: 100%; border-collapse: collapse; font-size: 13pt; }
        td, th { border-bottom: 1px solid #999; padding: 2.5mm 2mm; text-align: left; vertical-align: top; }
        td.n { width: 16mm; text-align: center; font-size: 16pt; font-weight: 700; }
        td.ok { width: 12mm; } td.ok span { display: inline-block; width: 6mm; height: 6mm; border: 1.5px solid #000; }
        small { display: block; color: #444; font-size: 10pt; }
      </style></head><body>
      <h1>Qué sacar · ${esc(fDate(hoy()))}</h1>
      <p>${esc(plural(ordenes.length, 'pedido', 'pedidos'))} por preparar · ${esc(plural(total, 'unidad', 'unidades'))}</p>
      <table><thead><tr><th>Cant.</th><th>Producto</th><th></th></tr></thead><tbody>
      ${filas.map((f) => `<tr><td class="n">${f.cant}</td><td>${esc(f.producto)}<small>${f.pedidos.map((p) => `${esc(p.cliente)} (${p.cant})`).join(' · ')}</small></td><td class="ok"><span></span></td></tr>`).join('')}
      </tbody></table>
      <script>window.onload = () => { window.print(); };</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="card" style={{ marginTop: 10 }}>
      <div className="row">
        <h2 style={{ margin: 0 }}>Qué sacar de la estantería</h2>
        <span className="sub" style={{ margin: 0 }}>{plural(ordenes.length, 'pedido', 'pedidos')} por preparar · {plural(total, 'unidad', 'unidades')}</span>
        <span className="sp" />
        <button type="button" disabled={!filas.length} onClick={async () => setMsg((await copiar(texto())) ? '✓ Copiada. Pegala en WhatsApp o Excel.' : 'No se pudo copiar.')}>Copiar</button>
        <button type="button" className="pri" disabled={!filas.length} onClick={imprimir}>🖨 Imprimir lista</button>
      </div>
      <p className="sub" style={{ margin: '4px 0 10px' }}>Todo lo que falta preparar, sumado por producto y color. Tocá un producto para ver de qué pedidos es.{msg ? ' ' + msg : ''}</p>
      {filas.length ? (
        <div className="qs">
          {filas.map((f) => (
            <div key={f.producto} className={`qs-f ${abierto === f.producto ? 'abierto' : ''}`}>
              <button type="button" className="qs-h" onClick={() => setAbierto(abierto === f.producto ? null : f.producto)} aria-expanded={abierto === f.producto}>
                <b className="qs-n">{f.cant}</b>
                <span className="qs-p">{f.producto}</span>
                <span className="sub small">{plural(f.pedidos.length, 'pedido', 'pedidos')}</span>
              </button>
              {abierto === f.producto && (
                <div className="qs-d">
                  {f.pedidos.map((p, i) => (
                    <button key={p.id + i} type="button" className="lnk" onClick={() => onVer(p.id)}><b>{p.cant}</b> · {p.cliente}</button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : <div className="empty">No queda nada por preparar ✓</div>}
    </div>
  );
}
