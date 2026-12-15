/**
 * Mercado Libre → pedidos de la app (solo servidor).
 * Docs: https://developers.mercadolibre.com.ar/es_ar/gestiona-ventas  ·  /es_ar/autenticacion-y-autorizacion
 *
 * Cómo funciona:
 *  - ML avisa por webhook (orders_v2 / shipments). El aviso se guarda en ml_eventos y se procesa aparte.
 *  - Procesar = volver a consultar el pedido en la API (nunca se confía en el aviso) y crear o actualizar
 *    la fila en "ordenes" con clave única ML-<pack o pedido>. Procesarlo dos veces no cambia nada.
 *  - Una vez por día (y con el botón "Sincronizar ahora") se reintentan los avisos con error y se traen
 *    los pedidos de las últimas 48 h, por si algún aviso no llegó.
 */
import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { admin, guardarIntegracion, leerIntegracion } from './servidor';

const API = 'https://api.mercadolibre.com';
const AUTH = 'https://auth.mercadolibre.com.ar/authorization';
const PROV = 'mercadolibre';
const MAX_INTENTOS = 8;

export type MlCred = {
  access_token: string; refresh_token: string; expires_at: number; user_id: string; nickname?: string;
  error?: string | null; ultima_sync?: string | null; ultima_sync_detalle?: string | null;
};

export const config = () => ({
  appId: process.env.ML_APP_ID || '',
  secret: process.env.ML_CLIENT_SECRET || '',
  /** Opcional: si está, solo se acepta esa cuenta vendedora */
  userId: process.env.ML_USER_ID || '',
});
const configurado = () => { const c = config(); return !!(c.appId && c.secret); };
const redirectUri = (origen: string) => `${origen}/api/mercadolibre/callback`;

/* ───────────── Conexión (OAuth) ───────────── */

/** "state" firmado: solo vale si lo generó este servidor para un usuario logueado, y vence en 10 minutos */
function firmar(txt: string) { return createHmac('sha256', config().secret).update(txt).digest('base64url'); }
export function urlConectar(origen: string) {
  const { appId } = config();
  if (!configurado()) throw new Error('Faltan ML_APP_ID / ML_CLIENT_SECRET en las variables de Vercel');
  const cuerpo = Buffer.from(JSON.stringify({ exp: Date.now() + 10 * 60_000, n: randomBytes(8).toString('hex') })).toString('base64url');
  const q = new URLSearchParams({ response_type: 'code', client_id: appId, redirect_uri: redirectUri(origen), state: `${cuerpo}.${firmar(cuerpo)}` });
  return `${AUTH}?${q}`;
}
export function stateValido(state: string | null) {
  const [cuerpo, firma] = (state || '').split('.');
  if (!cuerpo || !firma) return false;
  const a = Buffer.from(firma), b = Buffer.from(firmar(cuerpo));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(cuerpo, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

type TokenResp = { access_token?: string; refresh_token?: string; expires_in?: number; user_id?: number | string; message?: string; error?: string };
async function pedirToken(params: Record<string, string>): Promise<{ ok: boolean; j: TokenResp }> {
  const { appId, secret } = config();
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ client_id: appId, client_secret: secret, ...params }),
    cache: 'no-store',
  });
  const j = (await r.json().catch(() => ({}))) as TokenResp;
  return { ok: r.ok && !!j.access_token && !!j.refresh_token, j };
}
const credDe = (j: TokenResp, previa?: MlCred | null): MlCred => ({
  ...(previa || {}),
  access_token: j.access_token!, refresh_token: j.refresh_token!,
  expires_at: Date.now() + (j.expires_in || 21600) * 1000, user_id: String(j.user_id ?? previa?.user_id ?? ''), error: null,
});

/** Cambia el código del callback por las claves y las guarda. Devuelve un texto para mostrar. */
export async function conectar(code: string, origen: string): Promise<string> {
  const { ok, j } = await pedirToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(origen) });
  if (!ok) return 'No se pudo conectar: ' + (j.message || j.error || 'Mercado Libre no devolvió la clave');
  const permitido = config().userId;
  if (permitido && String(j.user_id) !== permitido) return 'Esa no es la cuenta de Mercado Libre de Broker';
  const cred = credDe(j);
  try {
    const yo = await fetch(`${API}/users/me`, { headers: { Authorization: `Bearer ${cred.access_token}` }, cache: 'no-store' });
    if (yo.ok) cred.nickname = ((await yo.json()) as { nickname?: string }).nickname;
  } catch { /* el apodo es solo para mostrar */ }
  await guardarIntegracion(PROV, cred);
  return 'ok';
}

const leerCred = () => leerIntegracion<MlCred>(PROV);

/**
 * Clave vigente. ML entrega un refresh_token nuevo en cada renovación y el anterior deja de servir:
 * si dos procesos renuevan a la vez, el segundo falla; en ese caso se relee la base y se usa la del primero.
 */
async function token(forzar = false): Promise<MlCred> {
  const cred = await leerCred();
  if (!cred?.refresh_token) throw new Error('Mercado Libre no está conectado');
  if (!forzar && cred.expires_at - 5 * 60_000 > Date.now()) return cred;
  const { ok, j } = await pedirToken({ grant_type: 'refresh_token', refresh_token: cred.refresh_token });
  if (ok) {
    const nueva = credDe(j, cred);
    const { error } = await admin().from('integraciones')
      .update({ datos: nueva, actualizado_at: new Date().toISOString() })
      .eq('proveedor', PROV).eq('datos->>refresh_token', cred.refresh_token);
    if (error) throw new Error(error.message);
    return nueva;
  }
  const otra = await leerCred();
  if (otra && otra.refresh_token !== cred.refresh_token && otra.expires_at > Date.now()) return otra;
  const motivo = 'La conexión con Mercado Libre se cortó: volvé a conectarla';
  await guardarIntegracion(PROV, { ...cred, error: `${motivo} (${j.message || j.error || 'sin detalle'})` });
  throw new Error(motivo);
}

class ErrorMl extends Error { constructor(msg: string, public status: number) { super(msg); } }
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET a la API con reintentos (429 / 5xx / red) y renovación de la clave si vence en el medio */
async function mlGet<T>(path: string): Promise<T> {
  let cred = await token();
  let renovada = false;
  for (let i = 0; ; i++) {
    let r: Response;
    try {
      r = await fetch(API + path, { headers: { Authorization: `Bearer ${cred.access_token}` }, cache: 'no-store' });
    } catch (e) {
      if (i >= 3) throw e;
      await esperar(500 * 2 ** i); continue;
    }
    if (r.ok) return (await r.json()) as T;
    if (r.status === 401 && !renovada) { cred = await token(true); renovada = true; continue; }
    if ((r.status === 429 || r.status >= 500) && i < 3) { await esperar(500 * 2 ** i); continue; }
    throw new ErrorMl(`Mercado Libre respondió ${r.status} en ${path}: ${(await r.text()).slice(0, 200)}`, r.status);
  }
}

/* ───────────── Pedido de ML → fila de "ordenes" ───────────── */

type MlItem = { item?: { id?: string; title?: string; variation_attributes?: { name?: string; value_name?: string }[] }; quantity?: number };
type MlOrden = {
  id: number; status: string; pack_id?: number | null; date_created: string; date_closed?: string | null;
  seller?: { id?: number }; buyer?: { nickname?: string; first_name?: string; last_name?: string };
  order_items?: MlItem[]; shipping?: { id?: number | null };
};
type MlEnvio = {
  id: number; status?: string; mode?: string; logistic_type?: string; order_id?: number;
  receiver_address?: { receiver_name?: string };
  shipping_option?: { estimated_handling_limit?: { date?: string } };
  lead_time?: { estimated_handling_limit?: { date?: string } };
};
type MlPack = { id: number; orders?: { id: number }[]; shipment?: { id?: number } };

const PAGAS = ['paid', 'partially_refunded'];
const CANCELADAS = ['cancelled', 'invalid'];
const up = (s?: string | null) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
const ymdAR = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(iso));

export type Resultado = { resultado: 'ok' | 'ignorado'; detalle: string };

/** Trae el pedido (y los demás del mismo carrito) y lo crea, actualiza o cancela en la app */
export async function procesarOrden(orderId: string): Promise<Resultado> {
  const cred = await token();
  const o = await mlGet<MlOrden>(`/orders/${orderId}`);
  if (String(o.seller?.id) !== cred.user_id) return { resultado: 'ignorado', detalle: 'No es una venta de la cuenta conectada' };

  // Carrito: varias órdenes de ML con un mismo envío = un solo pedido para el depósito
  let pack: MlPack | null = null;
  if (o.pack_id) pack = await mlGet<MlPack>(`/packs/${o.pack_id}`).catch(() => null);
  const ids = pack?.orders?.length ? pack.orders.map((x) => String(x.id)) : [String(o.id)];
  const ords = await Promise.all(ids.map((id) => (id === String(o.id) ? o : mlGet<MlOrden>(`/orders/${id}`))));
  const clave = `ML-${o.pack_id || o.id}`;

  const envioId = o.shipping?.id || pack?.shipment?.id || null;
  const envio = envioId ? await mlGet<MlEnvio>(`/shipments/${envioId}`).catch((e) => {
    if (e instanceof ErrorMl && e.status === 404) return null;
    throw e;
  }) : null;

  const db = admin();
  const { data: actual, error: eSel } = await db.from('ordenes').select('id,estado,ml_ordenes,notas').eq('ml_clave', clave).maybeSingle();
  if (eSel) throw new Error(eSel.message);

  const pagas = ords.filter((x) => PAGAS.includes(x.status));
  const cancelada = (pagas.length === 0 && ords.some((x) => CANCELADAS.includes(x.status))) || envio?.status === 'cancelled';
  if (cancelada) {
    if (!actual) return { resultado: 'ignorado', detalle: `${clave} cancelado (nunca se cargó)` };
    if (actual.estado === 'cancelado') return { resultado: 'ok', detalle: `${clave} ya estaba cancelado` };
    if (actual.estado === 'despachado') {
      const aviso = '⚠ CANCELADO EN ML DESPUÉS DE DESPACHAR';
      if (!String(actual.notas || '').includes(aviso)) {
        await db.from('ordenes').update({ notas: `${aviso} · ${actual.notas || ''}`.slice(0, 200) }).eq('id', actual.id);
      }
      return { resultado: 'ok', detalle: `${clave} cancelado en ML pero ya estaba despachado` };
    }
    const { error } = await db.from('ordenes').update({ estado: 'cancelado', cancelado_at: new Date().toISOString() }).eq('id', actual.id);
    if (error) throw new Error(error.message);
    return { resultado: 'ok', detalle: `${clave} cancelado` };
  }
  if (envio?.logistic_type === 'fulfillment') return { resultado: 'ignorado', detalle: `${clave} es Full: lo despacha Mercado Libre` };
  if (!pagas.length) return { resultado: 'ignorado', detalle: `${clave} todavía no está pagado (${o.status})` };

  const items = pagas.flatMap((x) => x.order_items || []).map((it) => {
    const vars = (it.item?.variation_attributes || []).map((v) => v.value_name).filter(Boolean).join(' – ');
    return up(`${it.quantity || 1} ${it.item?.title || 'PRODUCTO'}${vars ? ' – ' + vars : ''}`);
  });
  const bultos = Math.max(1, Math.min(99, pagas.flatMap((x) => x.order_items || []).reduce((s, it) => s + (it.quantity || 1), 0)));
  const mlOrdenes = pagas.map((x) => String(x.id)).sort();
  const limite = envio?.shipping_option?.estimated_handling_limit?.date || envio?.lead_time?.estimated_handling_limit?.date || null;
  const datosMl = { ml_ordenes: mlOrdenes, ml_envio_id: envio ? String(envio.id) : null, ml_limite_despacho: limite };

  if (actual) {
    const cambioCarrito = (actual.ml_ordenes || []).slice().sort().join() !== mlOrdenes.join();
    const patch = actual.estado === 'pendiente' && cambioCarrito ? { ...datosMl, items, bultos } : datosMl;
    const { error } = await db.from('ordenes').update(patch).eq('id', actual.id);
    if (error) throw new Error(error.message);
    return { resultado: 'ok', detalle: `${clave} actualizado` };
  }

  const flex = envio?.logistic_type === 'self_service';
  const aAcordar = !envio || envio.mode === 'custom' || envio.mode === 'not_specified';
  const comprador = o.buyer || {};
  const nombre = envio?.receiver_address?.receiver_name || [comprador.first_name, comprador.last_name].filter(Boolean).join(' ') || comprador.nickname || 'COMPRADOR ML';
  const fila = {
    ml_clave: clave, ...datosMl,
    fecha: ymdAR(o.date_created), vendedora: flex ? 'ML FLEX' : 'ML', cliente: up(nombre), items, bultos,
    envio: aAcordar ? 'ANDREANI' : flex ? 'MERCADO ENVÍOS FLEX' : 'MERCADO ENVÍOS',
    notas: [`ML ${clave.slice(3)}`, comprador.nickname, aAcordar ? 'ENVÍO A ACORDAR CON EL COMPRADOR: CONFIRMAR TRANSPORTE' : ''].filter(Boolean).join(' · ').slice(0, 200),
    estado: 'pendiente', segs: {}, tests: {},
    creado_por: 'Mercado Libre', pagado_at: o.date_closed || o.date_created, pagado_por: 'Mercado Libre',
  };
  // Si otro proceso lo creó recién, el conflicto se ignora y queda una sola fila
  const { data: creada, error } = await db.from('ordenes').upsert(fila, { onConflict: 'ml_clave', ignoreDuplicates: true }).select('id');
  if (error) throw new Error(error.message);
  return { resultado: 'ok', detalle: creada?.length ? `${clave} creado` : `${clave} ya existía` };
}

/** Un aviso de ML → qué hacer */
async function procesarRecurso(topic: string, recurso: string): Promise<Resultado> {
  const id = recurso.match(/\d+/)?.[0];
  if (!id) return { resultado: 'ignorado', detalle: 'Aviso sin número' };
  if (topic === 'orders_v2' || topic === 'orders') return procesarOrden(id);
  if (topic === 'shipments') {
    const envio = await mlGet<MlEnvio>(`/shipments/${id}`);
    return envio.order_id ? procesarOrden(String(envio.order_id)) : { resultado: 'ignorado', detalle: 'Envío sin pedido' };
  }
  return { resultado: 'ignorado', detalle: `Tema ${topic} no se usa` };
}

/* ───────────── Avisos (webhook) ───────────── */

export type Aviso = { topic?: string; resource?: string; user_id?: number | string; application_id?: number | string };

/** Valida que el aviso sea para nuestra app y nuestra cuenta, y lo deja guardado para procesar */
export async function registrarAviso(a: Aviso): Promise<{ topic: string; recurso: string } | null> {
  const { appId, userId } = config();
  if (!a.topic || !a.resource || String(a.application_id) !== appId) return null;
  if (userId && String(a.user_id) !== userId) return null;
  const ev = { topic: a.topic, recurso: a.resource };
  const { error } = await admin().from('ml_eventos').upsert({
    ...ev, estado: 'pendiente', intentos: 0, ultimo_error: null, recibido_at: new Date().toISOString(), proximo_at: new Date().toISOString(),
  }, { onConflict: 'topic,recurso' });
  if (error) throw new Error(error.message);
  return ev;
}

type Evento = { topic: string; recurso: string; intentos: number };
async function procesarEvento(ev: Evento) {
  const db = admin();
  try {
    const r = await procesarRecurso(ev.topic, ev.recurso);
    await db.from('ml_eventos').update({ estado: r.resultado, detalle: r.detalle, ultimo_error: null, procesado_at: new Date().toISOString() })
      .eq('topic', ev.topic).eq('recurso', ev.recurso);
    return true;
  } catch (e) {
    const intentos = ev.intentos + 1;
    const minutos = Math.min(2 ** intentos, 12 * 60); // 2, 4, 8… minutos, hasta 12 h
    await db.from('ml_eventos').update({
      estado: intentos >= MAX_INTENTOS ? 'fallido' : 'error', intentos,
      ultimo_error: (e instanceof Error ? e.message : String(e)).slice(0, 500),
      proximo_at: new Date(Date.now() + minutos * 60_000).toISOString(),
    }).eq('topic', ev.topic).eq('recurso', ev.recurso);
    return false;
  }
}

/** Procesa los avisos pendientes o con error cuyo reintento ya venció */
export async function procesarPendientes(limite = 20) {
  const { data, error } = await admin().from('ml_eventos').select('topic,recurso,intentos')
    .in('estado', ['pendiente', 'error']).lte('proximo_at', new Date().toISOString())
    .order('recibido_at').limit(limite);
  if (error) throw new Error(error.message);
  let ok = 0, mal = 0;
  for (const ev of (data || []) as Evento[]) { if (await procesarEvento(ev)) ok++; else mal++; }
  return { ok, mal };
}

/* ───────────── Control diario ───────────── */

/** Reintenta avisos y trae las ventas de las últimas `horas`, por si algún aviso se perdió */
export async function sincronizar(horas = 48) {
  const cred = await token();
  const avisos = await procesarPendientes(50);
  const desde = new Date(Date.now() - horas * 3_600_000).toISOString().replace('Z', '-00:00');
  const vistos = new Set<string>();
  const res = { revisados: 0, creados: 0, errores: [] as string[] };
  for (let offset = 0; offset < 1000; offset += 50) {
    const q = new URLSearchParams({ seller: cred.user_id, 'order.date_created.from': desde, sort: 'date_desc', limit: '50', offset: String(offset) });
    const p = await mlGet<{ results?: MlOrden[]; paging?: { total?: number } }>(`/orders/search?${q}`);
    for (const o of p.results || []) {
      const clave = String(o.pack_id || o.id);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      try {
        const r = await procesarOrden(String(o.id));
        res.revisados++;
        if (r.detalle.endsWith(' creado')) res.creados++;
      } catch (e) { res.errores.push(`ML-${clave}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (!p.results?.length || offset + 50 >= (p.paging?.total || 0)) break;
  }
  const detalle = `${res.revisados} revisados · ${res.creados} nuevos · ${res.errores.length} con error · avisos ${avisos.ok} ok / ${avisos.mal} con error`;
  const actual = await leerCred();
  if (actual) await guardarIntegracion(PROV, { ...actual, ultima_sync: new Date().toISOString(), ultima_sync_detalle: detalle });
  return { ...res, avisos, detalle };
}

/** Estado para mostrar en Logística */
export async function estado() {
  if (!configurado()) return { configurado: false, conectado: false };
  const cred = await leerCred();
  const { count: conError } = await admin().from('ml_eventos').select('*', { count: 'exact', head: true }).in('estado', ['error', 'fallido']);
  const { data: ult } = await admin().from('ml_eventos').select('ultimo_error,recurso').in('estado', ['error', 'fallido'])
    .order('recibido_at', { ascending: false }).limit(1).maybeSingle();
  return {
    configurado: true, conectado: !!cred?.refresh_token && !cred.error, nickname: cred?.nickname || null,
    error: cred?.error || null, ultimaSync: cred?.ultima_sync || null, ultimaSyncDetalle: cred?.ultima_sync_detalle || null,
    avisosConError: conError || 0, ultimoError: ult ? `${ult.recurso}: ${ult.ultimo_error}` : null,
  };
}
