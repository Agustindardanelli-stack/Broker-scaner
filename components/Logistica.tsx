'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Orden, Seg } from '@/lib/types';
import BotonImprimir, { imprimirPedidos } from './Botonimprimir';
import { BIGGER, ahora, beep, daysAgo, fT, hoy, isToday, ymd, norm, plural, segsDe, up } from '@/lib/utils';
import { PedidoCard } from './ui';
import MercadoLibre from './MercadoLibre';
import { TABLA_VEND, semana, verMonto } from './Vendedoras';
import { celularWa, linkWhatsApp } from '@/lib/whatsapp';

const VENDEDORAS = ['MAGA', 'ML FLEX', 'ML', 'TN', 'TANIA'];

/** "$ 12.500,50" → 12500.5 (vacío → null) */
const leerMonto = (s: string): number | null => {
  const t = s.replace(/[^\d.,]/g, '');
  if (!t) return null;
  const n = parseFloat(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, ''));
  return Number.isFinite(n) ? n : null;
};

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
  const [tel, setTel] = useState('');
  const [venta, setVenta] = useState('');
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
    setNotas(editar.notas || ''); setMonto(editar.monto_envio == null ? '' : String(editar.monto_envio).replace('.', ',')); setTel(editar.telefono || ''); setVenta(editar.monto_venta == null ? '' : String(editar.monto_venta).replace('.', ',')); setNuevos([]); setSeg(''); setSegMsg(''); setMsg('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [editar]);

  const limpiar = () => {
    setEditar(null);
    setFecha(hoy()); setFechaManual(false); setDia(hoy());
    setCli(''); setPed(''); setBul(1); setEnv('ANDREANI'); setNotas(''); setMonto(''); setTel(''); setVenta(''); setNuevos([]); setSeg(''); setSegMsg('');
  };

  // Si el cliente ya compró antes con celular, se completa solo
  const telAnterior = useMemo(() => {
    const c = up(cli);
    if (!c) return '';
    return lista.find((o) => o.cliente === c && o.telefono && o.id !== editar?.id)?.telefono || '';
  }, [cli, lista, editar]);
  useEffect(() => { if (!editar && telAnterior && !tel) setTel(telAnterior); }, [telAnterior]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pedido repetido: el mismo cliente ya tiene un pedido cargado ese día
  const repetido = useMemo(() => {
    const c = up(cli);
    if (!c || editar) return null;
    return lista.find((o) => o.cliente === c && o.estado !== 'cancelado' && (o.fecha === fecha || isToday(o.creado_at))) || null;
  }, [cli, fecha, lista, editar]);
  const [dupOk, setDupOk] = useState(false);
  useEffect(() => { setDupOk(false); }, [repetido?.id]);

  // Tania / Magali: se pide cuánto vendió y el envío, y se muestra lo que lleva vendido en la semana
  const vendTabla = TABLA_VEND.find((t) => t.es(vend));
  const esVend = !!vendTabla;
  const semanaVend = useMemo(() => {
    if (!vendTabla) return null;
    const [a, b] = semana();
    const l = lista.filter((o) => vendTabla.es(o.vendedora) && o.estado !== 'cancelado' && o.fecha >= a && o.fecha <= b);
    return { nombre: vendTabla.nombre, pedidos: l.length, venta: l.reduce((s, o) => s + (o.monto_venta || 0), 0), envio: l.reduce((s, o) => s + (o.monto_envio || 0), 0) };
  }, [vendTabla, lista]);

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
    if (repetido && !dupOk) {
      setDupOk(true);
      setMsg(`⚠ ${repetido.cliente} ya tiene un pedido cargado ${fT(repetido.creado_at)}. Si es otro pedido distinto, tocá guardar de nuevo.`);
      return;
    }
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
      // Monto de venta y de envío: solo para Tania y Magali (a los demás no se les toca lo que tenían)
      monto_envio: esVend ? leerMonto(monto) : (editar?.monto_envio ?? null),
      ...(esVend && (venta.trim() || editar?.monto_venta != null) ? { monto_venta: leerMonto(venta) } : {}),
      // Solo se manda si hay celular (o si se borró uno que había): así anda aunque falte correr whatsapp.sql
      ...(tel.trim() || editar?.telefono ? { telefono: tel.trim() || null } : {}),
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
          <div className="f w3"><label htmlFor="pCli">Nombre y apellido del cliente</label><input id="pCli" ref={cliRef} list="lCli" value={cli} onChange={(e) => setCli(e.target.value)} placeholder="Ej: Jose Briceño" required className="upper" />
            {repetido && (
              <span className="tb pend" style={{ whiteSpace: 'normal' }}>
                ⚠ Ya tiene un pedido cargado {fT(repetido.creado_at)} ({(repetido.items || []).length} prod.) ·{' '}
                <button type="button" className="lnk" onClick={() => setDetalle(repetido.id)}>verlo</button>
              </span>
            )}
          </div>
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
          {esVend && <>
            <div className="f w1"><label htmlFor="pVenta">Monto venta ($)</label><input id="pVenta" inputMode="decimal" value={venta} onChange={(e) => setVenta(e.target.value)} placeholder="Ej: 85.000" /></div>
            <div className="f w1"><label htmlFor="pMonto">Monto envío ($)</label><input id="pMonto" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej: 12.500" /></div>
          </>}
          {semanaVend && (
            <div className="f w6"><span className="tb ok" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
              {semanaVend.nombre} esta semana: {semanaVend.pedidos} {semanaVend.pedidos === 1 ? 'pedido' : 'pedidos'} · vendió {verMonto(semanaVend.venta) || '$ 0'} · envíos {verMonto(semanaVend.envio) || '$ 0'}
            </span></div>
          )}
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
          <div className="f"><label htmlFor="pTel">Celular del cliente (WhatsApp)</label>
            <input id="pTel" type="tel" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="Ej: 358 4123456" />
            {tel.trim() && <span className="sub small">{celularWa(tel) ? '✓ ' + celularWa(tel) : 'Revisalo: tiene que ser código de área + número'}</span>}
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
                  ? <>
                    <a className="wa" href={linkWhatsApp(o)} target="_blank" rel="noopener noreferrer"
                      title={o.telefono ? 'Abre WhatsApp con el mensaje del seguimiento listo para mandar' : 'Sin celular cargado: WhatsApp te pide elegir el contacto'}
                      onClick={() => { if (!o.seg_pasado_at) tildar(o, 'seg_pasado', true); }}>
                      📲 WhatsApp{o.telefono ? '' : ' (elegir contacto)'}
                    </a>
                    {casilla(o, 'seg_pasado', '📨 Seguimiento pasado')}
                  </>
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

    </section>
  );
}
