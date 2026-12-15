'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Orden, Seg } from '@/lib/types';
import BotonImprimir, { imprimirPedidos } from './Botonimprimir';
import { BIGGER, ahora, beep, copiar, daysAgo, fDate, fT, hoy, isToday, ymd, norm, plural, segsDe, up } from '@/lib/utils';
import { PedidoCard } from './ui';
import MercadoLibre from './MercadoLibre';

const VENDEDORAS = ['MAGA', 'ML FLEX', 'ML', 'TN', 'TANIA'];

/** Tabla de envíos por vendedora: nombre que se muestra y cómo se reconoce en "Vendedora / canal" */
const TABLA_VEND = [
  { nombre: 'TANIA', es: (v: string) => up(v).startsWith('TANIA') },
  { nombre: 'MAGALI', es: (v: string) => up(v).startsWith('MAGA') },
];

/** "$ 12.500,50" → 12500.5 (vacío → null) */
const leerMonto = (s: string): number | null => {
  const t = s.replace(/[^\d.,]/g, '');
  if (!t) return null;
  const n = parseFloat(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, ''));
  return Number.isFinite(n) ? n : null;
};
const verMonto = (n?: number | null) => (n == null ? '' : '$ ' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 }));
/** Para pegar en Excel / Sheets en castellano: sin separador de miles, coma decimal */
const excelMonto = (n?: number | null) => (n == null ? '' : String(n).replace('.', ','));

export default function Logistica() {
  const { lista, codeIdx, crear, actualizar, oper, editar, setEditar, setDetalle } = useStore();
  const [fecha, setFecha] = useState(hoy());
  const [vend, setVend] = useState('');
  const [cli, setCli] = useState('');
  const [ped, setPed] = useState('');
  const [bul, setBul] = useState(1);
  const [env, setEnv] = useState('ANDREANI');
  const [notas, setNotas] = useState('');
  const [monto, setMonto] = useState('');
  const [tablaMsg, setTablaMsg] = useState('');
  const [seg, setSeg] = useState('');
  const [nuevos, setNuevos] = useState<string[]>([]);
  const [segMsg, setSegMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [dias, setDias] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [imprMsg, setImprMsg] = useState('');
  const [falta, setFalta] = useState<'' | 'seg' | 'pago'>('');
  const marcar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const cliRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { setVend(localStorage.getItem('vend') || ''); } catch {}
  }, []);

  // El día de hoy se actualiza solo (si la página queda abierta de un día para otro)
  const [dia, setDia] = useState(hoy());
  const [fechaManual, setFechaManual] = useState(false);
  useEffect(() => {
    const revisar = () => setDia(hoy());
    const t = setInterval(revisar, 60_000);
    document.addEventListener('visibilitychange', revisar);
    window.addEventListener('focus', revisar);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', revisar); window.removeEventListener('focus', revisar); };
  }, []);
  // Si cambia el día y nadie eligió otra fecha a mano, la fecha pasa a hoy
  useEffect(() => {
    if (!editar && !fechaManual) setFecha(dia);
  }, [dia, editar, fechaManual]);

  // Cargar un pedido para editar
  useEffect(() => {
    if (!editar) return;
    setFecha(editar.fecha); setVend(editar.vendedora); setCli(editar.cliente);
    setPed((editar.items || []).join('\n')); setBul(editar.bultos); setEnv(editar.envio);
    setNotas(editar.notas || ''); setMonto(editar.monto_envio == null ? '' : String(editar.monto_envio).replace('.', ',')); setNuevos([]); setSeg(''); setSegMsg(''); setMsg('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [editar]);

  const limpiar = () => {
    setEditar(null);
    setFecha(hoy()); setFechaManual(false); setDia(hoy());
    setCli(''); setPed(''); setBul(1); setEnv('ANDREANI'); setNotas(''); setMonto(''); setNuevos([]); setSeg(''); setSegMsg('');
  };

  const viejos = editar ? segsDe(editar) : [];
  const totalSegs = viejos.length + nuevos.length;

  const agregarSeg = (raw: string) => {
    const code = norm(raw);
    if (!code) { setSegMsg('Eso no parece un número de seguimiento.'); beep(false); return false; }
    const duenio = codeIdx.get(code);
    if (duenio && duenio !== editar?.id) {
      const o = lista.find((x) => x.id === duenio);
      setSegMsg(`⚠ ${code} ya es de ${o?.cliente || 'otro pedido'}.`); beep(false); return false;
    }
    if (nuevos.includes(code) || viejos.includes(code)) { setSegMsg(`${code} ya está cargado.`); return false; }
    if (env === BIGGER && totalSegs >= 1) {
      setSegMsg('Bigger lleva una sola etiqueta (la que se le pasa al cliente), sin importar los bultos. Quitá la anterior si te equivocaste.');
      beep(false); return false;
    }
    setNuevos((n) => [...n, code]); setSegMsg(''); beep(true);
    return true;
  };

  const onSegKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (seg.trim()) agregarSeg(seg);
    setSeg('');
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const items = ped.split('\n').map((s) => s.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean).map(up);
    if (!up(cli) || !items.length) { setMsg('Falta el cliente o el pedido.'); return; }
    let lista2 = nuevos;
    if (seg.trim()) {
      const c = norm(seg);
      if (!agregarSeg(seg) || !c) return;
      lista2 = [...nuevos, c];
      setSeg('');
    }
    const now = ahora();
    const segsNuevos: Record<string, Seg> = {};
    lista2.forEach((c) => { segsNuevos[c] = { at: now, por: oper }; });
    const body = {
      fecha: fecha || hoy(), vendedora: up(vend), cliente: up(cli), items,
      bultos: Math.max(1, Math.min(99, bul || 1)), envio: env, notas: notas.trim().slice(0, 200),
      monto_envio: leerMonto(monto),
    };
    setBusy(true);
    const err = editar
      ? await actualizar(editar.id, { ...body, segs: { ...(editar.segs || {}), ...segsNuevos } })
      : await crear({ ...body, segs: segsNuevos });
    setBusy(false);
    if (err) { setMsg(err); return; }
    try { localStorage.setItem('vend', body.vendedora); } catch {}
    setMsg(editar ? 'Cambios guardados.' : `✓ ${body.cliente} pasó a depósito.`);
    limpiar();
    cliRef.current?.focus();
  };

  // dias: 0 = hoy, -1 = solo ayer, 7 / 30 = últimos días
  const ayer = daysAgo(1);
  const desde = dias > 0 ? daysAgo(dias - 1) : hoy();
  const cargados = useMemo(
    () => lista
      .filter((o) => dias === -1
        ? o.fecha === ayer || ymd(new Date(o.creado_at)) === ayer
        : o.fecha >= desde || isToday(o.creado_at))
      .sort((a, b) => b.creado_at.localeCompare(a.creado_at)),
    [lista, desde, dias, ayer],
  );
  // Seleccionados que se ven en la lista, en el orden en que se cargaron
  const elegidos = useMemo(
    () => cargados.filter((o) => sel.has(o.id)).sort((a, b) => a.creado_at.localeCompare(b.creado_at)),
    [cargados, sel],
  );
  const todos = cargados.length > 0 && elegidos.length === cargados.length;
  const sinImprimir = cargados.filter((o) => !o.impreso_at);
  // Control: seguimiento pasado al cliente / pagado
  const faltaPasar = cargados.filter((o) => segsDe(o).length > 0 && !o.seg_pasado_at);
  const faltaCobrar = cargados.filter((o) => !o.pagado_at);
  const visibles = falta === 'seg' ? faltaPasar : falta === 'pago' ? faltaCobrar : cargados;

  // Tabla de envíos de Tania / Magali (del más viejo al más nuevo)
  const periodo = ({ 0: 'hoy', [-1]: 'ayer', 7: 'últimos 7 días', 30: 'últimos 30 días' } as Record<number, string>)[dias] || '';
  const porVend = useMemo(() => TABLA_VEND.map(({ nombre, es }) => {
    const filas = cargados.filter((o) => es(o.vendedora)).sort((a, b) => a.creado_at.localeCompare(b.creado_at));
    return {
      nombre, filas,
      total: filas.reduce((s, o) => s + (o.monto_envio || 0), 0),
      sinMonto: filas.filter((o) => o.monto_envio == null).length,
    };
  }), [cargados]);
  const copiarVend = async (nombre: string, filas: Orden[], total: number) => {
    const txt = [
      'FECHA\tVENDEDORA\tCLIENTE\tPEDIDO\tENVÍO\tMONTO ENVÍO',
      ...filas.map((o) => [fDate(o.fecha), nombre, o.cliente, (o.items || []).join(' | '), o.envio, excelMonto(o.monto_envio)].join('\t')),
      ['', '', '', '', 'TOTAL', excelMonto(total)].join('\t'),
    ].join('\n');
    setTablaMsg((await copiar(txt)) ? `✓ Copiada la tabla de ${nombre} (${plural(filas.length, 'pedido', 'pedidos')}). Pegala en Excel o Google Sheets.` : 'No se pudo copiar.');
  };

  const tildar = async (o: Orden, campo: 'seg_pasado' | 'pagado', si: boolean) => {
    const e = await actualizar(o.id, si
      ? { [`${campo}_at`]: ahora(), [`${campo}_por`]: oper }
      : { [`${campo}_at`]: null, [`${campo}_por`]: null });
    setImprMsg(e ? 'No se pudo guardar la marca: ' + e : '');
  };
  const casilla = (o: Orden, campo: 'seg_pasado' | 'pagado', texto: string) => {
    const at = o[`${campo}_at`]; const por = o[`${campo}_por`];
    return (
      <label className={`tb ${at ? 'ok' : 'pend'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
        title={at ? `${texto}: ${fT(at)}${por ? ' · ' + por : ''}` : 'Tocá para marcar'}>
        <input type="checkbox" checked={!!at} onChange={(e) => tildar(o, campo, e.target.checked)} />
        {texto}{at ? ` ${fT(at)}${por ? ' · ' + por : ''}` : ''}
      </label>
    );
  };

  // Al imprimir, quedan marcados como impresos (con hora y quién)
  const marcarImpresos = async (ords: Orden[]) => {
    const now = ahora();
    const errs = await Promise.all(ords.map((o) => actualizar(o.id, { impreso_at: now, impreso_por: oper })));
    const e = errs.find(Boolean);
    setImprMsg(e ? 'No se pudo marcar como impreso: ' + e : '');
    setSel(new Set());
  };
  const clientes = useMemo(() => Array.from(new Set(lista.map((o) => o.cliente))).sort().slice(0, 800), [lista]);
  const vends = useMemo(() => Array.from(new Set([...VENDEDORAS, ...lista.map((o) => o.vendedora)].filter(Boolean))).sort(), [lista]);

  return (
    <section>
      <MercadoLibre />
      <form className="card log" onSubmit={guardar} autoComplete="off">
        <div className="row">
          <h2>{editar ? `Editando pedido de ${editar.cliente}` : 'Nuevo pedido para depósito'}</h2>
          <span className="sp" />
          {editar && <button type="button" onClick={() => limpiar()}>Cancelar edición</button>}
        </div>
        <p className="sub">Lo mismo que la hoja que va al galpón. Al guardar, aparece al instante en Depósito.</p>
        <div className="grid">
          <div className="f w1"><label htmlFor="pFecha">Fecha</label><input id="pFecha" type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); setFechaManual(e.target.value !== hoy()); }} required /></div>
          <div className="f"><label htmlFor="pVend">Vendedora / canal</label><input id="pVend" list="lVend" value={vend} onChange={(e) => setVend(e.target.value)} placeholder="MAGA, TN, ML FLEX…" required /></div>
          <div className="f w3"><label htmlFor="pCli">Nombre y apellido del cliente</label><input id="pCli" ref={cliRef} list="lCli" value={cli} onChange={(e) => setCli(e.target.value)} placeholder="Ej: Jose Briceño" required className="upper" /></div>
          <div className="f w6"><label htmlFor="pPed">Pedido (un producto por renglón)</label>
            <textarea id="pPed" value={ped} onChange={(e) => setPed(e.target.value)} required
              placeholder={'1 KIT REVESTIK PISOS X 30KG, COLOR – CAFÉ IRLANDES – 2166\n1 KIT REVESTIK PISOS X 15KG, COLOR – CAFÉ IRLANDES – 2166'} />
          </div>
          <div className="f w1"><label htmlFor="pBul">Bultos</label><input id="pBul" type="number" min={1} max={99} value={bul} onChange={(e) => setBul(parseInt(e.target.value) || 1)} required /></div>
          <div className="f"><label htmlFor="pEnv">Envío</label>
            <select id="pEnv" value={env} onChange={(e) => setEnv(e.target.value)}>
              <option value="ANDREANI">ANDREANI PAQUETERÍA</option><option value={BIGGER}>ANDREANI BIGGER</option><option>RETIRA EN LOCAL</option><option>OTRO TRANSPORTE</option>
              <option>MERCADO ENVÍOS</option><option>MERCADO ENVÍOS FLEX</option>
            </select>
          </div>
          <div className="f w1"><label htmlFor="pMonto">Monto envío ($)</label><input id="pMonto" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej: 12.500" /></div>
          <div className="f w6"><label htmlFor="pSeg">Seguimiento Andreani · escaneá la etiqueta ({env === BIGGER ? 'Bigger: una sola' : 'una por bulto'})</label>
            <div className="segrow">
              <input id="pSeg" className="mono" value={seg} onChange={(e) => setSeg(e.target.value)} onKeyDown={onSegKey} placeholder="Escaneá o escribí el número y Enter" />
              <div className="codes">
                {viejos.map((c) => <span key={c} className="code">{c}</span>)}
                {nuevos.map((c, i) => (
                  <span key={c} className="code r">{c}
                    <button type="button" aria-label="Quitar" onClick={() => setNuevos((n) => n.filter((_, j) => j !== i))}>✕</button>
                  </span>
                ))}
              </div>
            </div>
            <span className="sub small">
              {segMsg || (totalSegs
                ? env === BIGGER
                  ? `✓ Bigger: una sola etiqueta para ${bul === 1 ? 'el bulto' : `los ${bul} bultos`}`
                  : `${plural(totalSegs, 'etiqueta', 'etiquetas')} de ${plural(bul, 'bulto', 'bultos')}${totalSegs < bul ? ' — si cada bulto tiene su etiqueta, escaneá las que faltan' : ''}`
                : '')}
            </span>
          </div>
          <div className="f w3"><label htmlFor="pNot">Notas para depósito (opcional)</label><input id="pNot" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Urgente, frágil…" /></div>
        </div>
        <datalist id="lVend">{vends.map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="lCli">{clientes.map((v) => <option key={v} value={v} />)}</datalist>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="pri" type="submit" disabled={busy}>{editar ? 'Guardar cambios' : 'Guardar y pasar a depósito'}</button>
          <span className="sub" style={{ margin: 0 }}>{msg}</span>
        </div>
      </form>

      <div className="card">
        <div className="row">
          <h2>Pedidos cargados</h2><span className="sp" />
          <div className="chips">
            {[[0, 'Hoy'], [-1, 'Ayer'], [7, '7 días'], [30, '30 días']].map(([d, l]) => (
              <button key={d} type="button" className={dias === d ? 'on' : ''} onClick={() => setDias(d as number)}>{l}</button>
            ))}
          </div>
        </div>
        {cargados.length > 0 && (
          <div className="row" style={{ marginBottom: 10 }}>
            <button type="button" onClick={() => setSel(todos ? new Set() : new Set(cargados.map((o) => o.id)))}>
              {todos ? 'Quitar selección' : 'Seleccionar todos'}
            </button>
            <button type="button" disabled={!sinImprimir.length} onClick={() => setSel(new Set(sinImprimir.map((o) => o.id)))}>
              Seleccionar sin imprimir ({sinImprimir.length})
            </button>
            <button type="button" className="pri" disabled={!elegidos.length} onClick={() => { const e = elegidos; if (imprimirPedidos(e)) marcarImpresos(e); }}>
              Imprimir seleccionados ({elegidos.length})
            </button>
          </div>
        )}
        {cargados.length > 0 && (
          <div className="chips" style={{ marginBottom: 10 }}>
            <button type="button" className={falta === '' ? 'on' : ''} onClick={() => setFalta('')}>Todos ({cargados.length})</button>
            <button type="button" className={falta === 'seg' ? 'on' : ''} onClick={() => setFalta('seg')}>📨 Falta pasar seguimiento ({faltaPasar.length})</button>
            <button type="button" className={falta === 'pago' ? 'on' : ''} onClick={() => setFalta('pago')}>💲 Falta que paguen ({faltaCobrar.length})</button>
          </div>
        )}
        {imprMsg && <p className="sub" style={{ color: 'var(--bad)' }}>{imprMsg}</p>}
        {visibles.length ? (
          <div className="cards">
            {visibles.map((o) => (
              <PedidoCard key={o.id} o={o}>
                {o.impreso_at
                  ? <span className="tb ok" title={'Impreso por ' + (o.impreso_por || '—')}>🖨 Impreso {fT(o.impreso_at)}{o.impreso_por ? ' · ' + o.impreso_por : ''}</span>
                  : <span className="tb pend">Sin imprimir</span>}
                {casilla(o, 'pagado', '💲 Pagado')}
                {segsDe(o).length
                  ? casilla(o, 'seg_pasado', '📨 Seguimiento pasado')
                  : <span className="tb" title="Todavía no tiene número de seguimiento">📨 Sin seguimiento aún</span>}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={sel.has(o.id)} onChange={() => marcar(o.id)} /> Seleccionar
                </label>
                <button type="button" onClick={() => setDetalle(o.id)}>Ver / editar</button>
                <BotonImprimir o={o} onImpreso={marcarImpresos} />
              </PedidoCard>
            ))}
          </div>
        ) : <div className="empty">{cargados.length ? '¡Nada pendiente! Están todos al día.' : 'Todavía no hay pedidos cargados en este período.'}</div>}
      </div>

      <div className="card">
        <div className="row">
          <h2>Envíos por vendedora</h2><span className="sp" />
          <span className="sub" style={{ margin: 0 }}>Mismo período que “Pedidos cargados” ({periodo})</span>
        </div>
        {tablaMsg && <p className="sub">{tablaMsg}</p>}
        {porVend.map(({ nombre, filas, total, sinMonto }) => (
          <div key={nombre} style={{ marginTop: 14 }}>
            <div className="row">
              <h3 style={{ margin: 0 }}>{nombre}</h3>
              <span className="sub" style={{ margin: 0 }}>
                {plural(filas.length, 'pedido', 'pedidos')} · total envío <b>{verMonto(total)}</b>
                {sinMonto ? ` · ${sinMonto} sin monto` : ''}
              </span>
              <span className="sp" />
              <button type="button" disabled={!filas.length} onClick={() => copiarVend(nombre, filas, total)}>Copiar para Excel / Sheets</button>
            </div>
            {filas.length ? (
              <table className="stack">
                <thead><tr><th>Fecha</th><th>Cliente</th><th>Pedido</th><th>Envío</th><th>Monto envío</th></tr></thead>
                <tbody>
                  {filas.map((o) => (
                    <tr key={o.id} onClick={() => setDetalle(o.id)}>
                      <td data-l="Fecha" className="h">{fDate(o.fecha)}</td>
                      <td data-l="Cliente"><b>{o.cliente}</b></td>
                      <td data-l="Pedido" className="small">{(o.items || []).join(' | ')}</td>
                      <td data-l="Envío">{o.envio}</td>
                      <td data-l="Monto envío" className="n">{o.monto_envio == null ? <span className="tb pend">falta</span> : verMonto(o.monto_envio)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="empty">Sin pedidos de {nombre} en este período.</div>}
          </div>
        ))}
      </div>
    </section>
  );
}
