'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Orden } from '@/lib/types';
import { EST, ahora, fT, key, norm, plural, segsDe } from '@/lib/utils';
import { Modal, PedidoCard, Resultado, useResultado } from './ui';

/** Pedidos que todavía no salieron (incluye los viejos que quedaron en "Listo para retiro") */
const porSalir = (o: Orden) => o.estado === 'pendiente' || o.estado === 'preparado';

export default function Deposito() {
  const { lista, ords, codeIdx, actualizar, oper, setDetalle } = useStore();
  const { res, n, show } = useResultado({ kind: 'idle', title: 'Listo para escanear', detail: 'Al escanear la etiqueta, el pedido queda como enviado a Andreani. Si la etiqueta no está cargada, te pregunto de qué pedido es.' });
  const [val, setVal] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [pq, setPq] = useState('');
  const inRef = useRef<HTMLInputElement>(null);

  const foco = () => setTimeout(() => { if (!pick) inRef.current?.focus(); }, 0);
  useEffect(() => { foco(); }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps

  const err = (e: string | null) => { if (e) show({ kind: 'bad', title: 'No se pudo guardar', detail: e }); return !e; };

  /** Cambios para dejar el pedido como enviado (si ya lo estaba, no toca el estado) */
  const enviar = (o: Orden, extra: Partial<Orden> = {}): Partial<Orden> => {
    if (o.estado === 'despachado') return extra;
    const now = ahora();
    return { ...extra, estado: 'despachado', preparado_at: o.preparado_at || now, preparado_por: o.preparado_por || oper, despachado_at: now, despachado_por: oper };
  };

  /** Volver el pedido a como estaba antes del escaneo */
  const deshacer = (o: Orden, code: string) => ({
    label: 'Deshacer', fn: async () => {
      await actualizar(o.id, {
        segs: o.segs || {}, estado: o.estado,
        preparado_at: o.preparado_at, preparado_por: o.preparado_por,
        despachado_at: o.despachado_at, despachado_por: o.despachado_por,
      });
      show({ kind: 'warn', title: 'Deshecho', who: o.cliente, detail: code + ' · el pedido volvió a como estaba.' });
    },
  });

  const avisoEnviado = (o: Orden, segs: Orden['segs'], code: string) => {
    const total = Object.keys(segs).length;
    const leidas = Object.values(segs).filter((s) => s.retiradoAt).length;
    show({
      kind: 'ok', title: 'ENVIADO A ANDREANI', who: o.cliente,
      detail: `${code} · etiqueta ${leidas} de ${total}${leidas < total ? ' — faltan escanear etiquetas de este pedido' : ''}`
        + (total < o.bultos ? `\nOjo: el pedido dice ${o.bultos} bultos y tiene ${total} etiqueta(s).` : ''),
      actions: [deshacer(o, code)],
    });
  };

  /** Etiqueta que ya estaba cargada en el pedido */
  const escanearCargada = async (o: Orden, code: string) => {
    const segs = { ...(o.segs || {}), [code]: { ...o.segs[code], retiradoAt: ahora(), retiradoPor: oper } };
    setBusy(true);
    const ok = err(await actualizar(o.id, enviar(o, { segs })));
    setBusy(false);
    if (ok) avisoEnviado(o, segs, code);
  };

  /** Etiqueta nueva que se asigna al pedido elegido en el buscador */
  const unirEtiqueta = async (o: Orden, code: string) => {
    const now = ahora();
    const segs = { ...(o.segs || {}), [code]: { at: now, por: oper, retiradoAt: now, retiradoPor: oper } };
    if (err(await actualizar(o.id, enviar(o, { segs })))) avisoEnviado(o, segs, code);
  };

  /** Pedidos que no van por Andreani (retira en local / otro transporte) */
  const marcarEnviado = async (o: Orden) => {
    if (err(await actualizar(o.id, enviar(o))))
      show({ kind: 'ok', title: 'ENVIADO / ENTREGADO', who: o.cliente, detail: `${plural(o.bultos, 'bulto', 'bultos')} · ${o.envio}` });
  };

  const escanear = async (e: FormEvent) => {
    e.preventDefault();
    const v = val; setVal('');
    if (!v.trim() || busy) return;
    const code = norm(v);
    if (!code) { show({ kind: 'bad', title: 'Código no válido', detail: 'Lo leído no parece un seguimiento: ' + v.slice(0, 40) }); return; }
    const id = codeIdx.get(code);
    if (!id) { setPick(code); setPq(''); return; }
    const o = ords.get(id)!;
    const s = o.segs[code];
    if (s?.retiradoAt) {
      show({ kind: 'warn', title: 'Ya estaba escaneada', who: o.cliente, detail: `${code} · ${EST[o.estado]} ${fT(s.retiradoAt)}`, actions: [{ label: 'Ver pedido', fn: () => setDetalle(o.id) }] });
      return;
    }
    await escanearCargada(o, code);
  };

  const elegir = (o: Orden) => {
    const code = pick!;
    setPick(null);
    unirEtiqueta(o, code);
  };

  const pendientes = useMemo(() => {
    const k = key(q);
    return lista
      .filter((o) => porSalir(o) && (!k || key(o.cliente).includes(k)))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado_at.localeCompare(b.creado_at));
  }, [lista, q]);

  const opciones = useMemo(() => {
    const k = key(pq);
    return lista
      .filter((o) => porSalir(o) && o.envio === 'ANDREANI' && (!k || key(o.cliente).includes(k)))
      .sort((a, b) => a.creado_at.localeCompare(b.creado_at))
      .slice(0, 40);
  }, [lista, pq]);

  return (
    <section onClick={(e) => { if (!(e.target as HTMLElement).closest('input,button,a,select,textarea')) foco(); }}>
      <form className="scan dep" onSubmit={escanear} autoComplete="off">
        <label htmlFor="sd"><b>Escaneá la etiqueta Andreani</b> <span className="sub">· encuentra el pedido y lo marca enviado a Andreani</span></label>
        <input id="sd" ref={inRef} className="mono" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Esperando escaneo…" autoFocus />
        <Resultado res={res} n={n} onAction={foco} />
      </form>

      <div className="card">
        <div className="row">
          <h2>Por preparar</h2><span className="sp" />
          <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente…" />
        </div>
        <p className="sub">Del más viejo al más nuevo. Preparalo, pegá la etiqueta y escaneala.</p>
        {pendientes.length ? (
          <div className="cards">
            {pendientes.map((o) => (
              <PedidoCard key={o.id} o={o}>
                {o.envio === 'ANDREANI'
                  ? <span className="sub" style={{ margin: 0 }}>Escaneá su etiqueta para marcarlo enviado{segsDe(o).length ? '' : ' · sin seguimiento cargado'}</span>
                  : <button className="pri" type="button" onClick={() => marcarEnviado(o)}>Marcar enviado / entregado</button>}
              </PedidoCard>
            ))}
          </div>
        ) : <div className="empty">No hay pedidos por preparar.</div>}
      </div>

      <Modal open={!!pick} onClose={() => { setPick(null); show({ kind: 'warn', title: 'Cancelado', detail: 'La etiqueta no se asignó.' }); }}>
        <h3>¿De qué pedido es esta etiqueta?</h3>
        <p className="sub" style={{ margin: 0 }}>Etiqueta <b className="mono">{pick}</b></p>
        <input className="pkq" autoFocus value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Escribí parte del nombre…"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (opciones[0]) elegir(opciones[0]); } }} />
        <div className="pick">
          {opciones.length ? opciones.map((o) => (
            <button key={o.id} type="button" onClick={() => elegir(o)}>
              <b>{o.cliente}</b>
              {o.vendedora} · {plural(o.bultos, 'bulto', 'bultos')} · {EST[o.estado]}
              {segsDe(o).length ? ` · ya tiene ${segsDe(o).length} etiqueta(s)` : ''}
            </button>
          )) : <div className="empty">No hay pedidos con ese nombre. ¿Logística ya lo cargó?</div>}
        </div>
        <div className="row"><span className="sp" /><button type="button" onClick={() => { setPick(null); show({ kind: 'warn', title: 'Cancelado', detail: 'La etiqueta no se asignó.' }); }}>Cancelar</button></div>
      </Modal>
    </section>
  );
}
