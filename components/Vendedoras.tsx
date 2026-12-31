'use client';
import { useMemo, useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import { guardarMeta, metaDe, useMetas } from '@/lib/metas';
import type { Orden } from '@/lib/types';
import { copiar, fDate, hoy, plural, up, ymd } from '@/lib/utils';

/** Tabla de envíos por vendedora: nombre que se muestra y cómo se reconoce en "Vendedora / canal" */
export const TABLA_VEND = [
  { nombre: 'TANIA', es: (v: string) => up(v).startsWith('TANIA') },
  { nombre: 'MAGALI', es: (v: string) => up(v).startsWith('MAGA') },
];
/** "12.000.000" / "12 millones" / "$ 12000000" → 12000000 */
const leerMeta = (t: string) => {
  const x = t.toLowerCase();
  const n = parseFloat(x.replace(/[^\d,]/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return Math.round(/mill|m\b/.test(x) && n < 1000 ? n * 1_000_000 : n);
};

/** Barra de avance hacia la meta semanal de una vendedora, con el botón para cambiarla */
export function Meta({ vendedora, venta, editable = false }: { vendedora: string; venta: number; editable?: boolean }) {
  const { oper } = useStore();
  const metas = useMetas();
  const meta = metaDe(metas, vendedora);
  const [cambiando, setCambiando] = useState(false);
  const [txt, setTxt] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pct = Math.min(100, Math.round((venta / meta) * 100));
  const llego = venta >= meta;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const n = leerMeta(txt);
    if (!n || n < 1000) { setErr('Escribí un monto, por ejemplo 12.000.000'); return; }
    setBusy(true);
    const e2 = await guardarMeta(vendedora, n, oper);
    setBusy(false);
    if (e2) { setErr(e2); return; }
    setCambiando(false); setErr('');
  };

  return (
    <div className="meta">
      <div className="row" style={{ gap: 6 }}>
        <b>Meta semanal</b>
        <span className="sub" style={{ margin: 0 }}>{verMonto(venta) || '$ 0'} de {verMonto(meta)} · {Math.round((venta / meta) * 100)}%</span>
        <span className="sp" />
        {llego ? <span className="tb ok">🎯 ¡Llegó a la meta!</span> : <span className="tb pend">Faltan {verMonto(meta - venta)}</span>}
        {editable && !cambiando && (
          <button type="button" className="ghost" onClick={() => { setTxt(meta.toLocaleString('es-AR')); setErr(''); setCambiando(true); }}>✏️ Cambiar meta</button>
        )}
      </div>
      {cambiando && (
        <form className="row" style={{ gap: 6, marginTop: 6 }} onSubmit={guardar}>
          <label htmlFor={'meta-' + vendedora} className="sub" style={{ margin: 0 }}>Nueva meta de {vendedora} por semana ($)</label>
          <input id={'meta-' + vendedora} inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} style={{ maxWidth: 180 }} autoFocus />
          <button type="submit" className="pri" disabled={busy}>Guardar</button>
          <button type="button" onClick={() => setCambiando(false)}>Cancelar</button>
          {err && <span className="tb bad" style={{ whiteSpace: 'normal' }}>{err}</span>}
        </form>
      )}
      <div className={`barra ${llego ? 'lleno' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>
    </div>
  );
}

export const esDeTablaVend = (o: Orden) => TABLA_VEND.some((t) => t.es(o.vendedora));

export const verMonto = (n?: number | null) => (n == null ? '' : '$ ' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 }));
/** Para pegar en Excel / Sheets en castellano: sin separador de miles, coma decimal */
const excelMonto = (n?: number | null) => (n == null ? '' : String(n).replace('.', ','));

/**
 * La comisión se cobra por semana: de lunes a domingo. Arranca sola cada lunes en "Esta semana";
 * "Semana pasada" queda para liquidar lo que cerró el domingo.
 */
type Per = 'semana' | 'pasada' | 'hoy' | 'mes';
const PERIODOS: [Per, string][] = [['semana', 'Esta semana'], ['pasada', 'Semana pasada'], ['hoy', 'Hoy'], ['mes', 'Este mes']];

/** Lunes y domingo (YYYY-MM-DD) de la semana actual (atras = 0) o de las anteriores */
export function semana(atras = 0): [string, string] {
  const l = new Date();
  l.setHours(12, 0, 0, 0);
  l.setDate(l.getDate() - ((l.getDay() + 6) % 7) - 7 * atras); // getDay: 0 = domingo
  const d = new Date(l);
  d.setDate(l.getDate() + 6);
  return [ymd(l), ymd(d)];
}
const corta = (f: string) => f.slice(8, 10) + '/' + f.slice(5, 7);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function nombrePer(per: Per): string {
  if (per === 'semana' || per === 'pasada') {
    const [a, b] = semana(per === 'pasada' ? 1 : 0);
    return `${per === 'semana' ? 'esta semana' : 'semana pasada'} (lun ${corta(a)} al dom ${corta(b)})`;
  }
  if (per === 'mes') return MESES[new Date().getMonth()];
  return 'hoy';
}

export default function Vendedoras() {
  const { lista, setDetalle } = useStore();
  const [per, setPer] = useState<Per>('semana');
  const [msg, setMsg] = useState('');

  const enPeriodo = (o: Orden) => {
    const d = o.fecha, cargado = ymd(new Date(o.creado_at));
    if (per === 'mes') return d.slice(0, 7) === hoy().slice(0, 7);
    if (per === 'hoy') return d === hoy() || cargado === hoy();
    const [a, b] = semana(per === 'pasada' ? 1 : 0);
    return d >= a && d <= b;
  };

  const porVend = useMemo(() => TABLA_VEND.map(({ nombre, es }) => {
    const filas = lista.filter((o) => es(o.vendedora) && o.estado !== 'cancelado' && enPeriodo(o))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado_at.localeCompare(b.creado_at));
    return {
      nombre, filas,
      total: filas.reduce((s, o) => s + (o.monto_envio || 0), 0),
      venta: filas.reduce((s, o) => s + (o.monto_venta || 0), 0),
      sinMonto: filas.filter((o) => o.monto_envio == null).length,
    };
  }), [lista, per]); // eslint-disable-line react-hooks/exhaustive-deps

  const copiarVend = async (nombre: string, filas: Orden[], total: number, venta: number) => {
    const txt = [
      'FECHA\tVENDEDORA\tCLIENTE\tPEDIDO\tENVÍO\tMONTO VENTA\tMONTO ENVÍO',
      ...filas.map((o) => [fDate(o.fecha), nombre, o.cliente, (o.items || []).join(' | '), o.envio, excelMonto(o.monto_venta), excelMonto(o.monto_envio)].join('\t')),
      ['', '', '', '', 'TOTAL', excelMonto(venta), excelMonto(total)].join('\t'),
    ].join('\n');
    setMsg((await copiar(txt)) ? `✓ Copiada la tabla de ${nombre} (${plural(filas.length, 'pedido', 'pedidos')}). Pegala en Excel o Google Sheets.` : 'No se pudo copiar.');
  };

  return (
    <section>
      <div className="card">
        <div className="row">
          <h2 style={{ margin: 0 }}>Envíos de Tania y Magali</h2><span className="sp" />
          <div className="chips">
            {PERIODOS.map(([p, l]) => (
              <button key={p} type="button" className={per === p ? 'on' : ''} onClick={() => setPer(p)}>{l}</button>
            ))}
          </div>
        </div>
        <p className="sub" style={{ margin: '6px 0 0' }}>
          Se cargan desde Logística, en “Vendedora / canal” (TANIA o MAGA…) con el monto del envío. Tocá un pedido para verlo o completar el monto. La comisión va por semana, de lunes a domingo: cada lunes arranca de cero.
        </p>
        {msg && <p className="sub" style={{ margin: '8px 0 0' }}>{msg}</p>}
      </div>

      {porVend.map(({ nombre, filas, total, venta, sinMonto }) => (
        <div key={nombre} className="card">
          <div className="row">
            <h2 style={{ margin: 0 }}>{nombre}</h2>
            <span className="sub" style={{ margin: 0 }}>
              {nombrePer(per)} · {plural(filas.length, 'pedido', 'pedidos')} · vendió <b>{verMonto(venta) || '$ 0'}</b> · total envío <b>{verMonto(total) || '$ 0'}</b>
              {sinMonto ? <> · <span className="tb pend">{sinMonto} sin monto</span></> : ''}
            </span>
            <span className="sp" />
            <button type="button" disabled={!filas.length} onClick={() => copiarVend(nombre, filas, total, venta)}>Copiar para Excel / Sheets</button>
          </div>
          {(per === 'semana' || per === 'pasada') && <Meta vendedora={nombre} venta={venta} editable={per === 'semana'} />}
          {filas.length ? (
            <table className="stack" style={{ marginTop: 10 }}>
              <thead><tr><th>Fecha</th><th>Cliente</th><th>Pedido</th><th>Envío</th><th>Venta</th><th>Monto envío</th></tr></thead>
              <tbody>
                {filas.map((o) => (
                  <tr key={o.id} onClick={() => setDetalle(o.id)}>
                    <td data-l="Fecha" className="h">{fDate(o.fecha)}</td>
                    <td data-l="Cliente"><b>{o.cliente}</b></td>
                    <td data-l="Pedido" className="small">{(o.items || []).join(' | ')}</td>
                    <td data-l="Envío">{o.envio}</td>
                    <td data-l="Venta" className="n">{o.monto_venta == null ? <span className="sub">—</span> : verMonto(o.monto_venta)}</td>
                    <td data-l="Monto envío" className="n">{o.monto_envio == null ? <span className="tb pend">falta</span> : verMonto(o.monto_envio)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td /><td /><td /><td style={{ fontWeight: 800 }}>TOTAL</td><td className="n" style={{ fontWeight: 800 }}>{verMonto(venta) || '$ 0'}</td><td className="n" style={{ fontWeight: 800 }}>{verMonto(total) || '$ 0'}</td></tr></tfoot>
            </table>
          ) : <div className="empty">Sin pedidos de {nombre} {nombrePer(per)}.</div>}
        </div>
      ))}
    </section>
  );
}
