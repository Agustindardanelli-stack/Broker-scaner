/**
 * Aviso de pedido nuevo en el depósito: sirena fuerte y después una voz que dice el cliente.
 * La voz es de Google (/api/voz) y se reproduce amplificada, para que se oiga en el galpón.
 * Si Google no está configurado o falla, habla la voz de la compu (más baja, pero algo dice).
 */
import { supabase } from './supabase';
import { audioCtx, hablar, salidaFuerte, sirena } from './utils';

const GANANCIA = 3; // igual que la sirena; el compresor evita que se rompa
const guardadas = new Map<string, AudioBuffer>();
let sinGoogle = false; // falta la clave en Vercel: no seguir preguntando

export function textoAviso(clientes: string[]): string {
  const nombres = clientes.map((c) => c.trim()).filter(Boolean);
  if (nombres.length <= 1) return '¡Nuevo pedido! ¡Nuevo pedido!' + (nombres[0] ? ` Para ${nombres[0]}.` : '');
  const lista = nombres.slice(0, 3);
  return `¡${nombres.length} pedidos nuevos! Para ${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}${nombres.length > 3 ? ', y más' : ''}.`;
}

async function vozGoogle(texto: string): Promise<AudioBuffer | null> {
  if (sinGoogle) return null;
  const ya = guardadas.get(texto);
  if (ya) return ya;
  try {
    const { data } = await supabase.auth.getSession();
    const ctrl = new AbortController();
    const corte = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch('/api/voz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data.session?.access_token || '') },
      body: JSON.stringify({ texto }),
      signal: ctrl.signal,
    }).finally(() => clearTimeout(corte));
    if (r.status === 503) { sinGoogle = true; return null; }
    if (!r.ok) { console.warn('Voz de Google:', (await r.json().catch(() => ({}))).error || r.status); return null; }
    const buf = await audioCtx().decodeAudioData(await r.arrayBuffer());
    if (guardadas.size > 30) guardadas.clear();
    guardadas.set(texto, buf);
    return buf;
  } catch (e) {
    console.warn('Voz de Google:', e);
    return null;
  }
}

function reproducir(buf: AudioBuffer) {
  const ctx = audioCtx();
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  g.gain.value = GANANCIA;
  src.connect(g); g.connect(salidaFuerte(ctx));
  src.start();
}

/** Sirena y después la voz: "¡Nuevo pedido! ¡Nuevo pedido! Para Juan Pérez." */
export function sonarNuevo(clientes: string[] = []) {
  const texto = textoAviso(clientes);
  const voz = vozGoogle(texto); // se pide mientras suena la sirena, así está lista al terminar
  const dura = sirena();
  setTimeout(async () => {
    const buf = await voz;
    if (buf) { try { reproducir(buf); return; } catch {} }
    hablar(texto);
  }, dura * 1000 + 150);
}
