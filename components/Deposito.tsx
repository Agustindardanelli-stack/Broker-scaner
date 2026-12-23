'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Orden } from '@/lib/types';
import { EST, ahora, copiar, daysAgo, esAndreani, esBigger, fDate, fT, hoy, isToday, key, norm, plural, segsDe, sonarAlarma, sonarNuevo, ymd } from '@/lib/utils';
import { Items, LimiteMl, Modal, Resultado, useResultado } from './ui';

/** Hora en que pasan a retirar (Andreani, colecta de Mercado Envíos y Flex) */
const HORA_RETIRO = 17;
/** Cuántos minutos antes del retiro empieza la alarma si quedan pedidos sin armar, y cada cuánto vuelve a sonar */
const AVISO_ANTES_MIN = 60;
const AVISO_CADA_MIN = 15;

type Aviso = { id: string; cliente: string; detalle: string };
/** Notificación de la compu, solo si la pestaña no está a la vista y dieron permiso */
function notificar(titulo: string, cuerpo: string) {
  try {
    if (document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return;
    new Notification(titulo, { body: cuerpo, tag: titulo });
  } catch {}
}

/** Pedidos que todavía no salieron (incluye los viejos que quedaron en "Listo para retiro") */
const porSalir = (o: Orden) => o.estado === 'pendiente' || o.estado === 'preparado';

/** Columna del tablero */
type Etapa = 'pend' | 'prep' | 'listo';
const etapa = (o: Orden): Etapa => (o.estado === 'preparado' ? 'listo' : o.preparando_at ? 'prep' : 'pend');

/** Transporte, para filtrar y para el retiro */
type Grupo = 'andreani' | 'bigger' | 'me' | 'flex' | 'local' | 'otro';
const grupo = (o: Orden): Grupo => {
  if (esBigger(o)) return 'bigger';
  if (esAndreani(o.envio)) return 'andreani';
  const e = (o.envio || '').toUpperCase();
  if (e.includes('FLEX')) return 'flex';
  if (e.startsWith('MERCADO')) return 'me';
  if (e.startsWith('RETIRA')) return 'local';
  return 'otro';
};
const GRUPOS: [Grupo, string][] = [['andreani', 'Andreani'], ['bigger', 'Bigger'], ['me', 'Mercado Envíos'], ['flex', 'Flex'], ['local', 'Retira en local'], ['otro', 'Otro transporte']];
const COLOR: Record<Grupo, string> = { andreani: 'var(--dep)', bigger: '#ff9f43', me: '#f5d000', flex: 'var(--ok)', local: 'var(--retI)', otro: 'var(--retI)' };

/** Tiene que salir hoy según el plazo de Mercado Libre */
const urgente = (o: Orden) => {
  if (!o.ml_limite_despacho) return false;
  const fin = new Date(); fin.setHours(23, 59, 59, 999);
  return new Date(o.ml_limite_despacho) <= fin;
};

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
const hm = (t?: string | null) => (t ? new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '');

export default function Deposito() {
  const { lista, ords, codeIdx, actualizar, oper, setDetalle, status } = useStore();
  const { res, n, show } = useResultado({ kind: 'idle', title: 'Listo para escanear', detail: 'Escaneá la etiqueta del bulto: encuentra el pedido y lo marca enviado. Si la etiqueta no está cargada, te pregunto de qué pedido es.' });
  const [val, setVal] = useState('');
  const [q, setQ] = useState('');
  const [tr, setTr] = useState<Grupo | ''>('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [pq, setPq] = useState('');
  const [tab, setTab] = useState<'tablero' | 'env'>('tablero');
  const [per, setPer] = useState(0); // 0 = hoy, -1 = ayer, 7 = últimos 7 días
  const [eq, setEq] = useState('');
  const [cmsg, setCmsg] = useState('');
  const inRef = useRef<HTMLInputElement>(null);
  // Reloj: "hoy", "ayer" y la cuenta regresiva del retiro se actualizan solos
  const [ms, setMs] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setMs(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const dia = ymd(new Date(ms));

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
      actions: [deshacer(o, code), { label: 'Ver pedido', fn: () => setDetalle(o.id) }],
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

  /** Pedidos que no van por Andreani (Mercado Envíos, Flex, retira en local, otro transporte) */
  const marcarEnviado = async (o: Orden) => {
    if (err(await actualizar(o.id, enviar(o))))
      show({ kind: 'ok', title: 'ENVIADO / ENTREGADO', who: o.cliente, detail: `${plural(o.bultos, 'bulto', 'bultos')} · ${o.envio}` });
  };

  /** Tablero: mover el pedido de columna */
  const mover = async (o: Orden, a: Etapa) => {
    const now = ahora();
    const patch: Partial<Orden> =
      a === 'prep' && etapa(o) === 'pend' ? { preparando_at: now, preparando_por: oper }
      : a === 'prep' ? { estado: 'pendiente', preparado_at: null, preparado_por: null }
      : a === 'listo' ? { estado: 'preparado', preparado_at: now, preparado_por: oper, preparando_at: o.preparando_at || now, preparando_por: o.preparando_por || oper }
      : { preparando_at: null, preparando_por: null };
    err(await actualizar(o.id, patch));
    foco();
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
    if (o.estado === 'cancelado') {
      show({ kind: 'bad', title: 'NO DESPACHAR', who: o.cliente, detail: `${code} · el pedido está cancelado. Separalo y avisale a Logística.`, actions: [{ label: 'Ver pedido', fn: () => setDetalle(o.id) }] });
      return;
    }
    const s = o.segs[code];
    if (s?.retiradoAt) {
      show({ kind: 'warn', title: 'Ya estaba escaneada', who: o.cliente, detail: `${code} · ${EST[o.estado]} ${fT(s.retiradoAt)}${s.retiradoPor ? ' por ' + s.retiradoPor : ''}`, actions: [{ label: 'Ver pedido', fn: () => setDetalle(o.id) }] });
      return;
    }
    await escanearCargada(o, code);
  };

  const elegir = (o: Orden) => {
    const code = pick!;
    setPick(null);
    unirEtiqueta(o, code);
  };

  // ---- Lo que falta salir ----
  const todosPend = useMemo(() => lista.filter(porSalir), [lista]);
  const urgentes = useMemo(() => todosPend.filter(urgente), [todosPend, dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const tablero = useMemo(() => {
    const k = key(q);
    const l = todosPend
      .filter((o) => (!tr || grupo(o) === tr) && (!k || key(o.cliente).includes(k)))
      .sort((a, b) => (Number(urgente(b)) - Number(urgente(a)))
        || (a.ml_limite_despacho || '9').localeCompare(b.ml_limite_despacho || '9')
        || a.fecha.localeCompare(b.fecha) || a.creado_at.localeCompare(b.creado_at));
    return { pend: l.filter((o) => etapa(o) === 'pend'), prep: l.filter((o) => etapa(o) === 'prep'), listo: l.filter((o) => etapa(o) === 'listo') };
  }, [todosPend, q, tr, dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const chips = useMemo(() => GRUPOS.map(([g, nombre]) => ({ g, nombre, n: todosPend.filter((o) => grupo(o) === g).length })).filter((c) => c.n), [todosPend]);

  // ---- Retiro de hoy ----
  const retiro = new Date(ms); retiro.setHours(HORA_RETIRO, 0, 0, 0);
  const faltaMin = Math.round((retiro.getTime() - ms) / 60_000);
  const cuenta = faltaMin <= 0 ? 'El retiro de hoy ya pasó' : `Faltan ${faltaMin >= 60 ? Math.floor(faltaMin / 60) + ' h ' : ''}${faltaMin % 60} min`;
  const transportes = useMemo(() => ([
    ['Andreani', (o: Orden) => esAndreani(o.envio)],
    ['Mercado Envíos (colecta)', (o: Orden) => grupo(o) === 'me'],
    ['Flex', (o: Orden) => grupo(o) === 'flex'],
  ] as [string, (o: Orden) => boolean][]).map(([nombre, es]) => {
    const p = todosPend.filter(es);
    const listos = p.filter((o) => o.estado === 'preparado');
    return { nombre, pedidos: p.length, faltan: p.length - listos.length, bultos: sumaBultos(p), listos: sumaBultos(listos), urg: p.filter(urgente).length };
  }).filter((t) => t.pedidos), [todosPend, dia]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Avisos: pedido nuevo y retiro que se viene ----
  const [sonido, setSonido] = useState(true);
  useEffect(() => { try { setSonido(localStorage.getItem('avisos') !== 'no'); } catch {} }, []);
  const sonidoRef = useRef(sonido); sonidoRef.current = sonido;
  const cambiarSonido = () => {
    const si = !sonido;
    setSonido(si);
    try { localStorage.setItem('avisos', si ? 'si' : 'no'); } catch {}
    if (si) {
      sonarNuevo(); // también "destraba" el sonido del navegador
      try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch {}
    }
  };

  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const conocidos = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (status !== 'ok') return;
    if (!conocidos.current) { conocidos.current = new Set(lista.map((o) => o.id)); return; } // lo que ya estaba al abrir no avisa
    const llegaron = lista.filter((o) => !conocidos.current!.has(o.id));
    llegaron.forEach((o) => conocidos.current!.add(o.id));
    const nuevos = llegaron.filter((o) => o.estado === 'pendiente' && ms - new Date(o.creado_at).getTime() < 15 * 60_000);
    if (!nuevos.length) return;
    setAvisos((a) => [...nuevos.map((o) => ({ id: o.id, cliente: o.cliente, detalle: `${o.vendedora || 'Sin canal'} · ${plural(o.bultos, 'bulto', 'bultos')} · ${o.envio}` })), ...a].slice(0, 5));
    if (sonidoRef.current) sonarNuevo();
    notificar(nuevos.length === 1 ? 'Nuevo pedido para preparar' : `${nuevos.length} pedidos nuevos`, nuevos.map((o) => `${o.cliente} · ${plural(o.bultos, 'bulto', 'bultos')}`).join('\n'));
  }, [lista, status]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cada cartel de pedido nuevo se va solo al minuto
  useEffect(() => {
    if (!avisos.length) return;
    const t = setTimeout(() => setAvisos((a) => a.slice(0, -1)), 60_000);
    return () => clearTimeout(t);
  }, [avisos]);

  const sinArmar = useMemo(() => todosPend.filter((o) => etapa(o) !== 'listo' && (esAndreani(o.envio) || grupo(o) === 'me' || grupo(o) === 'flex')), [todosPend]);
  const enAlarma = faltaMin > 0 && faltaMin <= AVISO_ANTES_MIN && sinArmar.length > 0;
  const ultimaAlarma = useRef('');
  useEffect(() => {
    if (!enAlarma) return;
    const tanda = `${dia}-${Math.floor((AVISO_ANTES_MIN - faltaMin) / AVISO_CADA_MIN)}`; // una por cada tramo de 15 min
    if (ultimaAlarma.current === tanda) return;
    ultimaAlarma.current = tanda;
    if (sonidoRef.current) sonarAlarma();
    notificar(`Retiro de las ${HORA_RETIRO}:00`, `Faltan ${faltaMin} min y hay ${plural(sinArmar.length, 'pedido', 'pedidos')} sin armar`);
  }, [enAlarma, faltaMin, dia, sinArmar.length]);

  // ---- Lo que sale: enviados ----
  const diaEnvio = (o: Orden) => (o.despachado_at ? ymd(new Date(o.despachado_at)) : '');
  const enPeriodo = (o: Orden) => {
    const d = diaEnvio(o);
    if (!d) return false;
    if (per === -1) return d === daysAgo(1);
    if (per === 7) return d >= daysAgo(6);
    return d === hoy();
  };
  const enviadosHoy = useMemo(() => lista.filter((o) => o.estado === 'despachado' && diaEnvio(o) === dia), [lista, dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const incompletos = useMemo(() => lista.filter((o) => incompleto(o) && diaEnvio(o) >= daysAgo(6)), [lista, dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const faltanEtq = incompletos.reduce((s, o) => { const l = lectura(o); return s + l.total - l.leidas; }, 0);
  const enviados = useMemo(() => {
    const k = key(eq);
    return lista
      .filter((o) => o.estado === 'despachado' && enPeriodo(o) &&
        (!k || key([o.cliente, ...segsDe(o)].join(' ')).includes(k)))
      .sort((a, b) => (Number(incompleto(b)) - Number(incompleto(a))) || (b.despachado_at || '').localeCompare(a.despachado_at || ''));
  }, [lista, per, eq, dia]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Últimos escaneos de hoy (y lo que se marcó enviado sin etiqueta) */
  const feed = useMemo(() => lista.flatMap((o) => {
    const segs = Object.entries(o.segs || {}).filter(([, s]) => isToday(s.retiradoAt))
      .map(([c, s]) => ({ id: o.id + c, oid: o.id, cliente: o.cliente, codigo: c, at: s.retiradoAt!, por: s.retiradoPor || '', inc: incompleto(o) }));
    if (!segs.length && o.estado === 'despachado' && isToday(o.despachado_at))
      return [{ id: o.id, oid: o.id, cliente: o.cliente, codigo: o.envio, at: o.despachado_at!, por: o.despachado_por || '', inc: false }];
    return segs;
  }).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8), [lista, dia]); // eslint-disable-line react-hooks/exhaustive-deps

  const nombrePer = per === -1 ? 'ayer' : per === 7 ? 'últimos 7 días' : 'hoy';
  const copiarLista = async () => {
    const rows = [...enviados].sort((a, b) => (a.despachado_at || '').localeCompare(b.despachado_at || ''));
    const txt = [
      `ENVIADOS ${nombrePer.toUpperCase()} – ${fDate(hoy())} – ${plural(rows.length, 'pedido', 'pedidos')}, ${plural(sumaBultos(rows), 'bulto', 'bultos')}`,
      'HORA\tCLIENTE\tBULTOS\tETIQUETAS ESCANEADAS\tSEGUIMIENTO\tENVÍO\tPREPARÓ\tESCANEÓ',
      ...rows.map((o) => {
        const { leidas, total } = lectura(o);
        return [fT(o.despachado_at), o.cliente, o.bultos, total ? `${leidas} de ${total}` : '-', segsDe(o).join(' / '), o.envio, o.preparado_por || '', o.despachado_por || ''].join('\t');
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

  const tarjeta = (o: Orden) => {
    const et = etapa(o);
    const andreani = esAndreani(o.envio);
    const { leidas, total } = lectura(o);
    const quien = et === 'prep' ? `Preparando: ${o.preparando_por || '—'} ${hm(o.preparando_at)}`
      : et === 'listo' ? `Armado por ${o.preparado_por || '—'} ${hm(o.preparado_at)}` : '';
    return (
      <article key={o.id} className={`tj ${urgente(o) ? 'urg' : ''}`}>
        <div className="h">
          <div className="cl">{o.cliente}<small>{o.vendedora} · cargado {fT(o.creado_at)}</small></div>
          <div className="bx"><b>{o.bultos}</b>{o.bultos === 1 ? 'bulto' : 'bultos'}</div>
        </div>
        <div className="tags">
          <span className={`tg ${grupo(o)}`}>{o.envio}</span>
          <LimiteMl o={o} />
          {quien && <span className="tg quien">{quien}</span>}
        </div>
        <Items o={o} />
        {o.notas && <div className="nt">{o.notas}</div>}
        {et === 'listo' && andreani && (
          <div>
            <div className="et"><span>{esBigger(o) ? 'Bigger: una sola etiqueta' : 'Etiquetas escaneadas'}</span><span>{total ? `${leidas} de ${total}` : 'sin etiqueta cargada'}</span></div>
            <div className="barra ch"><i style={{ width: total ? `${Math.round((leidas / total) * 100)}%` : '0%' }} /></div>
          </div>
        )}
        <div className="acts">
          {et !== 'pend' && <button type="button" onClick={() => mover(o, et === 'listo' ? 'prep' : 'pend')} aria-label="Volver al paso anterior">← Volver</button>}
          {et === 'pend' && <button type="button" className="go emp" onClick={() => mover(o, 'prep')}>Empezar a preparar</button>}
          {et === 'prep' && <button type="button" className="go fin" onClick={() => mover(o, 'listo')}>Terminé: está armado</button>}
          {et === 'listo' && (andreani
            ? <span className="hint">{esBigger(o) ? 'Escaneá UNA sola etiqueta' : 'Escaneá la etiqueta'} ↑</span>
            : <button type="button" className="go env" onClick={() => marcarEnviado(o)}>Marcar enviado / entregado</button>)}
          <button type="button" onClick={() => setDetalle(o.id)}>Ver</button>
        </div>
      </article>
    );
  };

  const columna = (k: Etapa, titulo: string, l: Orden[]) => (
    <div className={`col ${k}`}>
      <div className="hd"><h3>{titulo}</h3><span className="c">{l.length}</span></div>
      {l.length ? l.map(tarjeta) : <div className="vacia">Nada por acá</div>}
    </div>
  );

  return (
    <section onClick={(e) => { if (!(e.target as HTMLElement).closest('input,button,a,select,textarea,tr')) foco(); }}>
      <div className="row" style={{ marginTop: 12 }}>
        <span className="sp" />
        <button type="button" className="ghost" onClick={() => sonarAlarma()} title={`Suena igual que la alarma de antes del retiro de las ${HORA_RETIRO}:00`}>🔊 Probar sirena</button>
        <button type="button" className="ghost" onClick={() => sonarNuevo()} title="Suena igual que cuando entra un pedido nuevo">🔊 Probar aviso</button>
        <button type="button" className={`ghost ${sonido ? '' : 'dan'}`} onClick={cambiarSonido} aria-pressed={sonido}>
          {sonido ? '🔔 Avisos con sonido' : '🔕 Avisos en silencio'}
        </button>
      </div>

      {enAlarma && (
        <div className="aviso alarma" role="alert">
          <b>⏰ Faltan {faltaMin} min para el retiro de las {HORA_RETIRO}:00</b>
          <span>{plural(sinArmar.length, 'pedido sin armar', 'pedidos sin armar')} ({plural(sumaBultos(sinArmar), 'bulto', 'bultos')}): {sinArmar.slice(0, 4).map((o) => o.cliente).join(', ')}{sinArmar.length > 4 ? '…' : ''}</span>
        </div>
      )}
      {avisos.length > 0 && (
        <div className="aviso nuevo" role="status">
          <div style={{ flex: 1 }}>
            <b>🆕 {avisos.length === 1 ? 'Entró un pedido nuevo' : `Entraron ${avisos.length} pedidos nuevos`}</b>
            {avisos.map((a) => (
              <button key={a.id} type="button" className="lnk" onClick={() => setDetalle(a.id)}><b>{a.cliente}</b> · {a.detalle}</button>
            ))}
          </div>
          <button type="button" className="ghost" onClick={() => setAvisos([])}>Entendido</button>
        </div>
      )}

      <div className="dtop">
        <form className="scan dep" onSubmit={escanear} autoComplete="off">
          <label htmlFor="sd"><b>Escaneá la etiqueta</b> <span className="sub">· encuentra el pedido y lo marca enviado</span></label>
          <input id="sd" ref={inRef} className="mono" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Esperando escaneo…" autoFocus />
        </form>
        <Resultado res={res} n={n} onAction={foco} />
      </div>

      <div className="kpis">
        <button type="button" className="kpi" onClick={() => setTab('tablero')}>
          <span className="k">POR PREPARAR</span><span className="n">{todosPend.length}</span>
          <span className="s">{plural(todosPend.length, 'pedido', 'pedidos')} · {plural(sumaBultos(todosPend), 'bulto', 'bultos')}</span>
        </button>
        <button type="button" className={`kpi ${urgentes.length ? 'bad' : ''}`} onClick={() => { setTab('tablero'); setTr(''); }}>
          <span className="k">URGENTES</span><span className="n">{urgentes.length}</span>
          <span className="s">{urgentes.length ? `plazo de ML: salen hoy a las ${HORA_RETIRO}:00` : 'nada con plazo hoy'}</span>
        </button>
        <button type="button" className="kpi okn" onClick={() => { setTab('env'); setPer(0); }}>
          <span className="k">ENVIADOS HOY</span><span className="n">{enviadosHoy.length}</span>
          <span className="s">{plural(enviadosHoy.length, 'pedido', 'pedidos')} · {plural(sumaBultos(enviadosHoy), 'bulto', 'bultos')}</span>
        </button>
        <button type="button" className={`kpi ${incompletos.length ? 'warn' : ''}`} onClick={() => { setTab('env'); setPer(7); }}>
          <span className="k">INCOMPLETOS (7 días)</span><span className="n">{incompletos.length}</span>
          <span className="s">{incompletos.length ? `faltan escanear ${plural(faltanEtq, 'etiqueta', 'etiquetas')}` : 'todo completo'}</span>
        </button>
      </div>

      <div className="card">
        <div className="row" style={{ alignItems: 'baseline' }}>
          <h2 style={{ margin: 0 }}>Retiro de hoy · {HORA_RETIRO}:00</h2>
          <b style={{ color: faltaMin > 0 && faltaMin <= 60 ? 'var(--bad)' : 'var(--depI)' }}>{cuenta}</b>
        </div>
        {transportes.length ? (
          <div className="retiro">
            {transportes.map((t) => (
              <div key={t.nombre}>
                <b>{t.nombre}</b>
                <div className={`barra ${t.faltan ? '' : 'lleno'}`}><i style={{ width: `${t.bultos ? Math.round((t.listos / t.bultos) * 100) : 0}%` }} /></div>
                <div className="sub small">
                  {t.listos} de {plural(t.bultos, 'bulto', 'bultos')} listos{t.faltan ? ` · faltan ${plural(t.faltan, 'pedido', 'pedidos')}` : ' ✓'}{t.urg ? ` · ${t.urg} urgente${t.urg === 1 ? '' : 's'}` : ''}
                </div>
              </div>
            ))}
          </div>
        ) : <p className="sub" style={{ margin: '8px 0 0' }}>No queda nada por despachar para el retiro ✓</p>}
      </div>

      <div className="chips" style={{ margin: '16px 0 0' }}>
        <button type="button" className={tab === 'tablero' ? 'on' : ''} onClick={() => setTab('tablero')}>Tablero ({todosPend.length})</button>
        <button type="button" className={tab === 'env' ? 'on' : ''} onClick={() => setTab('env')}>Enviados</button>
      </div>

      {tab === 'tablero' && (
        <div className="card" style={{ marginTop: 10 }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Tablero de trabajo</h2><span className="sp" />
            <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente…" aria-label="Buscar cliente" />
          </div>
          <p className="sub" style={{ margin: '4px 0 10px' }}>Empezar → armado → escanear. Lo urgente de Mercado Libre va arriba; después, del más viejo al más nuevo.</p>
          {chips.length > 1 && (
            <div className="chips">
              <button type="button" className={tr === '' ? 'on' : ''} onClick={() => setTr('')}>Todos ({todosPend.length})</button>
              {chips.map((c) => (
                <button key={c.g} type="button" className={tr === c.g ? 'on' : ''} onClick={() => setTr(c.g)}>
                  <span className="dot" style={{ background: COLOR[c.g], marginRight: 6 }} />{c.nombre} ({c.n})
                </button>
              ))}
            </div>
          )}
          <div className="tablero">
            {columna('pend', 'Por preparar', tablero.pend)}
            {columna('prep', 'En preparación', tablero.prep)}
            {columna('listo', 'Listo para despachar', tablero.listo)}
          </div>
        </div>
      )}

      {tab === 'env' && (
        <div className="card" style={{ marginTop: 10 }}>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h2>Enviados {nombrePer}</h2><span className="sp" />
            <div className="chips">
              {[[0, 'Hoy'], [-1, 'Ayer'], [7, '7 días']].map(([d, l]) => (
                <button key={d} type="button" className={per === d ? 'on' : ''} onClick={() => setPer(d as number)}>{l}</button>
              ))}
            </div>
            <input className="search" type="search" value={eq} onChange={(e) => setEq(e.target.value)} placeholder="Buscar cliente o seguimiento…" aria-label="Buscar cliente o seguimiento" />
            <button type="button" onClick={copiarLista} disabled={!enviados.length}>Copiar lista</button>
          </div>
          <p className="sub">{cmsg || `${plural(enviados.length, 'pedido', 'pedidos')} · ${plural(sumaBultos(enviados), 'bulto', 'bultos')}. Los incompletos aparecen primero, en naranja.`}</p>
          {enviados.length ? (
            <table className="stack">
              <thead><tr><th>Hora</th><th>Cliente</th><th>Bultos</th><th>Etiquetas</th><th>Seguimiento</th><th>Preparó / escaneó</th></tr></thead>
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
                      <td data-l="Preparó / escaneó">{[o.preparado_por, o.despachado_por].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <div className="empty">No hay pedidos enviados {nombrePer}.</div>}
        </div>
      )}

      <div className="dbot">
        <div className="card">
          <h2>Últimos escaneos</h2>
          {feed.length ? feed.map((f) => (
            <div key={f.id} className="feed">
              <span className={`dot ${f.inc ? 'inc' : ''}`} />
              <button type="button" onClick={() => setDetalle(f.oid)} style={{ flex: 1, textAlign: 'left', border: 0, background: 'none', padding: 0, minHeight: 0 }}>
                <b>{f.cliente}</b><div className="mono small sub" style={{ margin: 0 }}>{f.codigo}</div>
              </button>
              <span className="sub small" style={{ whiteSpace: 'nowrap' }}>{hm(f.at)}{f.por ? ' · ' + f.por : ''}</span>
            </div>
          )) : <div className="empty">Todavía no se escaneó nada hoy.</div>}
        </div>
        {incompletos.length > 0 && (
          <div className="card inc">
            <h2>Incompletos</h2>
            <p className="sub" style={{ margin: '0 0 8px' }}>Salieron con bultos sin escanear. Escaneá lo que falta.</p>
            {incompletos.map((o) => {
              const { leidas, total } = lectura(o);
              return (
                <div key={o.id} className="feed">
                  <button type="button" onClick={() => setDetalle(o.id)} style={{ flex: 1, textAlign: 'left', border: 0, background: 'none', padding: 0, minHeight: 0 }}><b>{o.cliente}</b></button>
                  <span>{leidas} de {total} · falta{total - leidas === 1 ? '' : 'n'} {total - leidas}</span>
                </div>
              );
            })}
          </div>
        )}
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
