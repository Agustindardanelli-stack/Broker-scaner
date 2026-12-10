'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Orden } from '@/lib/types';
import { EST, ahora, copiar, daysAgo, esAndreani, esBigger, fDate, fT, hoy, key, norm, plural, segsDe, ymd } from '@/lib/utils';
import { Modal, PedidoCard, Resultado, useResultado } from './ui';

/** Pedidos que todavía no salieron (incluye los viejos que quedaron en "Listo para retiro") */
const porSalir = (o: Orden) => o.estado === 'pendiente' || o.estado === 'preparado';

/** Etiquetas escaneadas / total de etiquetas del pedido (Bigger: con una sola alcanza) */
const lectura = (o: Pick<Orden, 'segs' | 'envio'>) => {
  const s = Object.values(o.segs || {});
  const leidas = s.filter((x) => x.retiradoAt).length;
  if (esBigger(o)) return { leidas: leidas ? 1 : 0, total: s.length ? 1 : 0 };
  return { leidas, total: s.length };
};
/** Enviado por Andreani pero con bultos sin escanear */
const incompleto = (o: Orden) => {
  const { leidas, total } = lectura(o);
  return o.estado === 'despachado' && total > 0 && leidas < total;
};
const sumaBultos = (l: Orden[]) => l.reduce((s, o) => s + (o.bultos || 0), 0);

const box: React.CSSProperties = { flex: '1 1 160px', padding: '10px 14px', borderRadius: 10, border: '1px solid var(--line, #ccc)' };

export default function Deposito() {
  const { lista, ords, codeIdx, actualizar, oper, setDetalle } = useStore();
  const { res, n, show } = useResultado({ kind: 'idle', title: 'Listo para escanear', detail: 'Al escanear la etiqueta, el pedido queda como enviado a Andreani. Si la etiqueta no está cargada, te pregunto de qué pedido es.' });
  const [val, setVal] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [pq, setPq] = useState('');
  const [tab, setTab] = useState<'pend' | 'env'>('pend');
  const [per, setPer] = useState(0); // 0 = hoy, -1 = ayer, 7 = últimos 7 días
  const [eq, setEq] = useState('');
  const [cmsg, setCmsg] = useState('');
  const inRef = useRef<HTMLInputElement>(null);
  // Para que "hoy" / "ayer" se actualicen solos al cambiar el día
  const [dia, setDia] = useState(hoy());
  useEffect(() => { const t = setInterval(() => setDia(hoy()), 60_000); return () => clearInterval(t); }, []);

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
    const { leidas, total } = lectura({ segs, envio: o.envio });
    show({
      kind: 'ok', title: 'ENVIADO A ANDREANI', who: o.cliente,
      detail: esBigger(o)
        ? `${code} · Bigger, ${plural(o.bultos, 'bulto', 'bultos')} con una sola etiqueta ✓`
        : `${code} · etiqueta ${leidas} de ${total}${leidas < total ? ' — faltan escanear etiquetas de este pedido' : ''}`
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

  // ---- Lo que sale: enviados ----
  const diaEnvio = (o: Orden) => (o.despachado_at ? ymd(new Date(o.despachado_at)) : '');
  const enPeriodo = (o: Orden) => {
    const d = diaEnvio(o);
    if (!d) return false;
    if (per === -1) return d === daysAgo(1);
    if (per === 7) return d >= daysAgo(6);
    return d === hoy();
  };
  const todosPend = useMemo(() => lista.filter(porSalir), [lista]);
  const enviadosHoy = useMemo(() => lista.filter((o) => o.estado === 'despachado' && diaEnvio(o) === dia), [lista, dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const incompletos = useMemo(() => lista.filter((o) => incompleto(o) && diaEnvio(o) >= daysAgo(6)), [lista, dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const enviados = useMemo(() => {
    const k = key(eq);
    return lista
      .filter((o) => o.estado === 'despachado' && enPeriodo(o) &&
        (!k || key([o.cliente, ...segsDe(o)].join(' ')).includes(k)))
      .sort((a, b) => (Number(incompleto(b)) - Number(incompleto(a))) || (b.despachado_at || '').localeCompare(a.despachado_at || ''));
  }, [lista, per, eq, dia]); // eslint-disable-line react-hooks/exhaustive-deps

  const nombrePer = per === -1 ? 'ayer' : per === 7 ? 'últimos 7 días' : 'hoy';
  const copiarLista = async () => {
    const rows = [...enviados].sort((a, b) => (a.despachado_at || '').localeCompare(b.despachado_at || ''));
    const txt = [
      `ENVIADOS ${nombrePer.toUpperCase()} – ${fDate(hoy())} – ${plural(rows.length, 'pedido', 'pedidos')}, ${plural(sumaBultos(rows), 'bulto', 'bultos')}`,
      'HORA\tCLIENTE\tBULTOS\tETIQUETAS ESCANEADAS\tSEGUIMIENTO\tENVÍO\tESCANEÓ',
      ...rows.map((o) => {
        const { leidas, total } = lectura(o);
        return [fT(o.despachado_at), o.cliente, o.bultos, total ? `${leidas} de ${total}` : '-', segsDe(o).join(' / '), o.envio, o.despachado_por || ''].join('\t');
      }),
    ].join('\n');
    setCmsg((await copiar(txt)) ? '✓ Lista copiada. Pegala en Excel o WhatsApp.' : 'No se pudo copiar.');
  };

  const opciones = useMemo(() => {
    const k = key(pq);
    return lista
      .filter((o) => porSalir(o) && esAndreani(o.envio) && (!k || key(o.cliente).includes(k)))
      .sort((a, b) => a.creado_at.localeCompare(b.creado_at))
      .slice(0, 40);
  }, [lista, pq]);

  return (
    <section onClick={(e) => { if (!(e.target as HTMLElement).closest('input,button,a,select,textarea,tr')) foco(); }}>
      <form className="scan dep" onSubmit={escanear} autoComplete="off">
        <label htmlFor="sd"><b>Escaneá la etiqueta Andreani</b> <span className="sub">· encuentra el pedido y lo marca enviado a Andreani</span></label>
        <input id="sd" ref={inRef} className="mono" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Esperando escaneo…" autoFocus />
        <Resultado res={res} n={n} onAction={foco} />
      </form>

      {/* Resumen: lo que entra y lo que sale */}
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', margin: '14px 0' }}>
        <button type="button" style={{ ...box, textAlign: 'left' }} onClick={() => setTab('pend')}>
          <div className="sub" style={{ margin: 0 }}>POR PREPARAR</div>
          <b style={{ fontSize: 22 }}>{plural(todosPend.length, 'pedido', 'pedidos')}</b>
          <div>{plural(sumaBultos(todosPend), 'bulto', 'bultos')}</div>
        </button>
        <button type="button" style={{ ...box, textAlign: 'left' }} onClick={() => { setTab('env'); setPer(0); }}>
          <div className="sub" style={{ margin: 0 }}>ENVIADOS HOY</div>
          <b style={{ fontSize: 22 }}>{plural(enviadosHoy.length, 'pedido', 'pedidos')}</b>
          <div>{plural(sumaBultos(enviadosHoy), 'bulto', 'bultos')}</div>
        </button>
        <button type="button" style={{ ...box, textAlign: 'left', ...(incompletos.length ? { borderColor: 'var(--dep, orange)', background: 'color-mix(in srgb, var(--dep, orange) 15%, transparent)' } : {}) }}
          onClick={() => { setTab('env'); setPer(7); }}>
          <div className="sub" style={{ margin: 0 }}>INCOMPLETOS (7 días)</div>
          <b style={{ fontSize: 22 }}>{plural(incompletos.length, 'pedido', 'pedidos')}</b>
          <div>{incompletos.length ? `faltan escanear ${plural(incompletos.reduce((s, o) => { const l = lectura(o); return s + l.total - l.leidas; }, 0), 'etiqueta', 'etiquetas')}` : 'todo completo'}</div>
        </button>
      </div>

      <div className="chips" style={{ marginBottom: 10 }}>
        <button type="button" className={tab === 'pend' ? 'on' : ''} onClick={() => setTab('pend')}>Pendientes ({todosPend.length})</button>
        <button type="button" className={tab === 'env' ? 'on' : ''} onClick={() => setTab('env')}>Enviados</button>
      </div>

      {tab === 'env' && (
        <div className="card">
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h2>Enviados {nombrePer}</h2><span className="sp" />
            <div className="chips">
              {[[0, 'Hoy'], [-1, 'Ayer'], [7, '7 días']].map(([d, l]) => (
                <button key={d} type="button" className={per === d ? 'on' : ''} onClick={() => setPer(d as number)}>{l}</button>
              ))}
            </div>
            <input className="search" type="search" value={eq} onChange={(e) => setEq(e.target.value)} placeholder="Buscar cliente o seguimiento…" />
            <button type="button" onClick={copiarLista} disabled={!enviados.length}>Copiar lista</button>
          </div>
          <p className="sub">{cmsg || `${plural(enviados.length, 'pedido', 'pedidos')} · ${plural(sumaBultos(enviados), 'bulto', 'bultos')}. Los incompletos aparecen primero, en naranja.`}</p>
          {enviados.length ? (
            <table className="stack">
              <thead><tr><th>Hora</th><th>Cliente</th><th>Bultos</th><th>Etiquetas</th><th>Seguimiento</th><th>Escaneó</th></tr></thead>
              <tbody>
                {enviados.map((o) => {
                  const { leidas, total } = lectura(o);
                  const inc = incompleto(o);
                  return (
                    <tr key={o.id} onClick={() => setDetalle(o.id)} style={inc ? { background: 'color-mix(in srgb, var(--dep, orange) 18%, transparent)' } : undefined}>
                      <td data-l="Hora" className="h">{fT(o.despachado_at)}</td>
                      <td data-l="Cliente"><b>{o.cliente}</b>{o.envio !== 'ANDREANI' ? <span className="sub"> · {o.envio}</span> : null}</td>
                      <td data-l="Bultos" className="n">{o.bultos}</td>
                      <td data-l="Etiquetas">{total ? (inc ? <span className="tb pend">{leidas} de {total} · faltan {total - leidas}</span> : `${leidas} de ${total} ✓`) : '-'}</td>
                      <td data-l="Seguimiento" className="mono small">
                        {segsDe(o).map((c) => {
                          const falta = inc && !o.segs[c].retiradoAt;
                          return <div key={c} style={falta ? { fontWeight: 700 } : undefined}>{c}{falta ? ' ← falta' : ''}</div>;
                        })}
                      </td>
                      <td data-l="Escaneó">{o.despachado_por || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <div className="empty">No hay pedidos enviados {nombrePer}.</div>}
        </div>
      )}

      {tab === 'pend' && <div className="card">
        <div className="row">
          <h2>Por preparar</h2><span className="sp" />
          <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente…" />
        </div>
        <p className="sub">Del más viejo al más nuevo. Preparalo, pegá la etiqueta y escaneala.</p>
        {pendientes.length ? (
          <div className="cards">
            {pendientes.map((o) => (
              <PedidoCard key={o.id} o={o}>
                {esAndreani(o.envio)
                  ? <span className="sub" style={{ margin: 0 }}>{esBigger(o) ? 'BIGGER · escaneá UNA sola etiqueta' : 'Escaneá su etiqueta'} para marcarlo enviado{segsDe(o).length ? '' : ' · sin seguimiento cargado'}</span>
                  : <button className="pri" type="button" onClick={() => marcarEnviado(o)}>Marcar enviado / entregado</button>}
              </PedidoCard>
            ))}
          </div>
        ) : <div className="empty">No hay pedidos por preparar.</div>}
      </div>}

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
