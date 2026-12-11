'use client';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Orden } from '@/lib/types';
import { ahora, copiar, esBigger, fDate, fT, hoy, isToday, norm, plural, segsDe } from '@/lib/utils';
import { PedidoCard, Resultado, useResultado } from './ui';

export default function Retiro() {
  const { lista, ords, codeIdx, actualizar, oper, setDetalle } = useStore();
  const { res, n, show } = useResultado({ kind: 'idle', title: 'Listo para escanear', detail: 'Cuando están todas las etiquetas de un pedido, pasa a Retirado.' });
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const inRef = useRef<HTMLInputElement>(null);
  const foco = () => setTimeout(() => inRef.current?.focus(), 0);

  const cargar = async (o: Orden, code: string) => {
    const now = ahora();
    // Bigger: con una sola etiqueta el pedido sale completo, sean los bultos que sean
    const resto = esBigger(o) ? 0 : segsDe(o).filter((c) => c !== code && !o.segs[c].retiradoAt).length;
    const patch: Partial<Orden> = { segs: { ...o.segs, [code]: { ...o.segs[code], retiradoAt: now, retiradoPor: oper } } };
    if (!resto) Object.assign(patch, { estado: 'despachado', despachado_at: now, despachado_por: oper });
    setBusy(true);
    const e = await actualizar(o.id, patch);
    setBusy(false);
    if (e) { show({ kind: 'bad', title: 'No se pudo guardar', detail: e }); return; }
    const total = segsDe(o).length;
    show({
      kind: 'ok', title: resto ? 'BULTO CARGADO' : 'RETIRADO', who: o.cliente,
      detail: code + (resto ? ` · faltan ${plural(resto, 'etiqueta', 'etiquetas')} de este pedido` : ` · pedido completo (${plural(o.bultos, 'bulto', 'bultos')}${esBigger(o) ? ', Bigger con una sola etiqueta' : ''})`)
        + (!esBigger(o) && total < o.bultos ?`\nOjo: el pedido dice ${o.bultos} bultos y tiene ${total} etiqueta(s).` : ''),
    });
  };

  const escanear = async (e: FormEvent) => {
    e.preventDefault();
    const v = val; setVal('');
    if (!v.trim() || busy) return;
    const code = norm(v);
    if (!code) { show({ kind: 'bad', title: 'Código no válido', detail: v.slice(0, 40) }); return; }
    const id = codeIdx.get(code);
    if (!id) { show({ kind: 'bad', title: 'Etiqueta sin pedido', detail: code + '\nNo está cargada. Que Logística o Depósito la carguen primero.' }); return; }
    const o = ords.get(id)!;
    if (o.segs[code].retiradoAt) { show({ kind: 'warn', title: 'Ya escaneada', who: o.cliente, detail: `${code} · retirada ${fT(o.segs[code].retiradoAt)}` }); return; }
    if (o.estado === 'pendiente') {
      show({ kind: 'bad', title: 'No pasó por Depósito', who: o.cliente, detail: code + '\nEl pedido todavía figura "por preparar".', actions: [{ label: 'Cargar igual', fn: () => cargar(o, code) }] });
      return;
    }
    await cargar(o, code);
  };

  const entregado = async (o: Orden) => {
    const e = await actualizar(o.id, { estado: 'despachado', despachado_at: ahora(), despachado_por: oper });
    show(e ? { kind: 'bad', title: 'No se pudo guardar', detail: e } : { kind: 'ok', title: 'ENTREGADO', who: o.cliente, detail: o.envio });
  };

  const esperando = useMemo(() => lista.filter((o) => o.estado === 'preparado').sort((a, b) => (a.preparado_at || '').localeCompare(b.preparado_at || '')), [lista]);
  const hoyRet = useMemo(() => lista.filter((o) => o.estado === 'despachado' && isToday(o.despachado_at)).sort((a, b) => (b.despachado_at || '').localeCompare(a.despachado_at || '')), [lista]);
  const bEsp = esperando.reduce((s, o) => s + o.bultos, 0);
  const bHoy = hoyRet.reduce((s, o) => s + o.bultos, 0);

  const copiarPlanilla = async () => {
    const rows = [...hoyRet].reverse();
    const txt = [
      `PLANILLA DE RETIRO – ${fDate(hoy())} – ${plural(rows.length, 'pedido', 'pedidos')}, ${plural(bHoy, 'bulto', 'bultos')}`,
      'CLIENTE\tBULTOS\tSEGUIMIENTO\tENVÍO\tHORA',
      ...rows.map((o) => [o.cliente, o.bultos, segsDe(o).join(' / '), o.envio, fT(o.despachado_at)].join('\t')),
    ].join('\n');
    setMsg((await copiar(txt)) ? '✓ Copiada. Pegala en Excel, Docs o WhatsApp.' : 'No se pudo copiar.');
  };

  return (
    <section onClick={(e) => { if (!(e.target as HTMLElement).closest('input,button,a,select,textarea,tr')) foco(); }}>
      <form className="scan ret" onSubmit={escanear} autoComplete="off">
        <label htmlFor="sr"><b>Escaneá cada bulto que se lleva Andreani</b></label>
        <input id="sr" ref={inRef} className="mono" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Esperando escaneo…" autoFocus />
        <Resultado res={res} n={n} onAction={foco} />
      </form>

      <div className="card">
        <div className="row"><h2>Esperando retiro</h2><span className="sp" /><span className="sub" style={{ margin: 0 }}>{plural(esperando.length, 'pedido', 'pedidos')} · {plural(bEsp, 'bulto', 'bultos')}</span></div>
        {esperando.length ? (
          <div className="cards">
            {esperando.map((o) => (
              <PedidoCard key={o.id} o={o}>
                {o.envio !== 'ANDREANI' && <button className="pri" type="button" onClick={() => entregado(o)}>Marcar entregado</button>}
              </PedidoCard>
            ))}
          </div>
        ) : <div className="empty">Nada esperando retiro.</div>}
      </div>

      <div className="card">
        <div className="row"><h2>Retirados hoy</h2><span className="sp" /><button type="button" onClick={copiarPlanilla}>Copiar planilla de retiro</button></div>
        <p className="sub">{msg || `${plural(hoyRet.length, 'pedido', 'pedidos')} · ${plural(bHoy, 'bulto', 'bultos')} entregados hoy.`}</p>
        {hoyRet.length > 0 && (
          <table className="stack">
            <thead><tr><th>Hora</th><th>Cliente</th><th>Bultos</th><th>Seguimiento</th></tr></thead>
            <tbody>
              {hoyRet.map((o) => (
                <tr key={o.id} onClick={() => setDetalle(o.id)}>
                  <td data-l="Hora" className="h">{fT(o.despachado_at)}</td>
                  <td data-l="Cliente"><b>{o.cliente}</b></td>
                  <td data-l="Bultos" className="n">{o.bultos}</td>
                  <td data-l="Seguimiento" className="mono">{segsDe(o).join(' / ') || o.envio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
