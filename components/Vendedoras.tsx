'use client';
import { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import type { Orden } from '@/lib/types';
import { copiar, daysAgo, fDate, hoy, isToday, plural, up, ymd } from '@/lib/utils';

/** Tabla de envíos por vendedora: nombre que se muestra y cómo se reconoce en "Vendedora / canal" */
export const TABLA_VEND = [
  { nombre: 'TANIA', es: (v: string) => up(v).startsWith('TANIA') },
  { nombre: 'MAGALI', es: (v: string) => up(v).startsWith('MAGA') },
];
export const esDeTablaVend = (o: Orden) => TABLA_VEND.some((t) => t.es(o.vendedora));

const verMonto = (n?: number | null) => (n == null ? '' : '$ ' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 }));
/** Para pegar en Excel / Sheets en castellano: sin separador de miles, coma decimal */
const excelMonto = (n?: number | null) => (n == null ? '' : String(n).replace('.', ','));

type Per = 'hoy' | 'ayer' | '7' | '30' | 'mes';
const PERIODOS: [Per, string][] = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', '7 días'], ['30', '30 días'], ['mes', 'Este mes']];
const NOMBRE: Record<Per, string> = { hoy: 'hoy', ayer: 'ayer', 7: 'últimos 7 días', 30: 'últimos 30 días', mes: 'este mes' };

export default function Vendedoras() {
  const { lista, setDetalle } = useStore();
  const [per, setPer] = useState<Per>('hoy');
  const [msg, setMsg] = useState('');

  const enPeriodo = (o: Orden) => {
    const d = o.fecha, cargado = ymd(new Date(o.creado_at));
    if (per === 'ayer') return d === daysAgo(1) || cargado === daysAgo(1);
    if (per === 'mes') return d.slice(0, 7) === hoy().slice(0, 7);
    if (per === 'hoy') return d >= hoy() || isToday(o.creado_at);
    return d >= daysAgo(Number(per) - 1) || isToday(o.creado_at);
  };

  const porVend = useMemo(() => TABLA_VEND.map(({ nombre, es }) => {
    const filas = lista.filter((o) => es(o.vendedora) && o.estado !== 'cancelado' && enPeriodo(o))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado_at.localeCompare(b.creado_at));
    return {
      nombre, filas,
      total: filas.reduce((s, o) => s + (o.monto_envio || 0), 0),
      sinMonto: filas.filter((o) => o.monto_envio == null).length,
    };
  }), [lista, per]); // eslint-disable-line react-hooks/exhaustive-deps

  const copiarVend = async (nombre: string, filas: Orden[], total: number) => {
    const txt = [
      'FECHA\tVENDEDORA\tCLIENTE\tPEDIDO\tENVÍO\tMONTO ENVÍO',
      ...filas.map((o) => [fDate(o.fecha), nombre, o.cliente, (o.items || []).join(' | '), o.envio, excelMonto(o.monto_envio)].join('\t')),
      ['', '', '', '', 'TOTAL', excelMonto(total)].join('\t'),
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
          Se cargan desde Logística, en “Vendedora / canal” (TANIA o MAGA…) con el monto del envío. Tocá un pedido para verlo o completar el monto.
        </p>
        {msg && <p className="sub" style={{ margin: '8px 0 0' }}>{msg}</p>}
      </div>

      {porVend.map(({ nombre, filas, total, sinMonto }) => (
        <div key={nombre} className="card">
          <div className="row">
            <h2 style={{ margin: 0 }}>{nombre}</h2>
            <span className="sub" style={{ margin: 0 }}>
              {NOMBRE[per]} · {plural(filas.length, 'pedido', 'pedidos')} · total envío <b>{verMonto(total) || '$ 0'}</b>
              {sinMonto ? <> · <span className="tb pend">{sinMonto} sin monto</span></> : ''}
            </span>
            <span className="sp" />
            <button type="button" disabled={!filas.length} onClick={() => copiarVend(nombre, filas, total)}>Copiar para Excel / Sheets</button>
          </div>
          {filas.length ? (
            <table className="stack" style={{ marginTop: 10 }}>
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
              <tfoot><tr><td /><td /><td /><td style={{ fontWeight: 800 }}>TOTAL</td><td className="n" style={{ fontWeight: 800 }}>{verMonto(total) || '$ 0'}</td></tr></tfoot>
            </table>
          ) : <div className="empty">Sin pedidos de {nombre} {NOMBRE[per]}.</div>}
        </div>
      ))}
    </section>
  );
}
