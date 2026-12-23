import type { Orden } from './types';

export const EST: Record<string, string> = {
  pendiente: 'Por preparar',
  preparado: 'Listo para retiro',
  despachado: 'Enviado',
  cancelado: 'Cancelado',
};

/** Tipos de envío Andreani: "ANDREANI" = paquetería (una etiqueta por bulto); BIGGER = una sola etiqueta */
export const BIGGER = 'ANDREANI BIGGER';
export const esAndreani = (envio?: string | null) => String(envio || '').startsWith('ANDREANI');
export const esBigger = (o: { envio?: string | null }) => o.envio === BIGGER;

export const ymd = (d: Date) =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const hoy = () => ymd(new Date());
export const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
};
export const fDate = (s?: string | null) => {
  if (!s) return '';
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}/${m}/${y.slice(2)}`;
};
export const fT = (t?: string | null) => {
  if (!t) return '';
  const d = new Date(t);
  const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  return ymd(d) === hoy() ? 'hoy ' + hm : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + hm;
};
export const isToday = (t?: string | null) => !!t && ymd(new Date(t)) === hoy();
export const ahora = () => new Date().toISOString();

export const up = (s?: string | null) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
export const key = (s?: string | null) =>
  up(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '');
export const plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`;
export const segsDe = (o: Orden) => Object.keys(o.segs || {});

/** Deja solo el número de seguimiento de lo que manda el lector (número suelto, QR con URL, etc.) */
export function norm(raw: string): string | null {
  let s = String(raw || '').trim();
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      const v = Array.from(u.searchParams.values()).find((x) => /\d{6,}/.test(x));
      s = v || u.pathname.split('/').filter(Boolean).pop() || s;
    } catch {}
  }
  // Andreani: 18 dígitos (ej 400400009207058001, el final es el bulto) o 15 dígitos (ej 360003283656300)
  const m = s.match(/(?:36|40)\d{16}/) || s.match(/(?:36|40)\d{13}/) || s.match(/\d{15}/);
  if (m) return m[0];
  s = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length >= 6 && s.length <= 60 ? s : null;
}

/** Qué renglones piden testeo de color. El testeo NO se usa: siempre false. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const needTest = (_i: string) => false;

export function tstate(o: Orden) {
  const t = o.tests || {};
  let need = 0, ok = 0, bad = 0;
  (o.items || []).forEach((i, k) => {
    if (!needTest(i)) return;
    need++;
    const r = t[String(k)];
    if (r && r.ok === true) ok++;
    else if (r && r.ok === false) bad++;
  });
  return { need, ok, bad, done: ok === need };
}

let actx: AudioContext | null = null;
export function beep(ok: boolean) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    actx = actx || new AC();
    const o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination);
    o.frequency.value = ok ? 1250 : 220;
    o.type = ok ? 'sine' : 'square';
    g.gain.value = 0.12;
    o.start();
    o.stop(actx.currentTime + (ok ? 0.12 : 0.45));
  } catch {}
}

/** Secuencia de tonos [frecuencia Hz, duración s]. Los navegadores solo suenan después de que alguien tocó la página. */
function tonos(seq: [number, number][], tipo: OscillatorType = 'sine', vol = 0.16) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    actx = actx || new AC();
    if (actx.state === 'suspended') actx.resume();
    let t = actx.currentTime;
    for (const [f, d] of seq) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.connect(g); g.connect(actx.destination);
      o.type = tipo; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.start(t); o.stop(t + d);
      t += d + 0.04;
    }
  } catch {}
}
/** Entró un pedido nuevo: despertador digital, 4 pitidos rápidos × 2 (fuerte: se tiene que oír en el galpón) */
export function sonarNuevo() {
  const bip: [number, number] = [2000, 0.09];
  tonos([bip, bip, bip, bip], 'square', 0.5);
  setTimeout(() => tonos([bip, bip, bip, bip], 'square', 0.5), 700);
}
/** Se viene el retiro y faltan pedidos: sirena que sube y baja, unos 3 segundos */
export function sonarAlarma() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    actx = actx || new AC();
    if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime, vueltas = 4, d = 0.75;
    const o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination);
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(700, t);
    for (let i = 0; i < vueltas; i++) {
      o.frequency.linearRampToValueAtTime(1700, t + i * d + d / 2);
      o.frequency.linearRampToValueAtTime(700, t + (i + 1) * d);
    }
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.05);
    g.gain.setValueAtTime(0.4, t + vueltas * d - 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, t + vueltas * d);
    o.start(t); o.stop(t + vueltas * d + 0.05);
  } catch {}
}

export async function copiar(txt: string) {
  try {
    await navigator.clipboard.writeText(txt);
    return true;
  } catch {
    return false;
  }
}
