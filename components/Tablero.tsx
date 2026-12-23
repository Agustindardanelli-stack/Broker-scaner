'use client';
import { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import type { Orden } from '@/lib/types';
import { EST, copiar, daysAgo, fDate, fT, hoy, key, plural, segsDe } from '@/lib/utils';
import { TBadge } from './ui';
import Estadisticas from './Estadisticas';

/** Trae TODOS los pedidos de la base (de a 1000) y baja un archivo que abre Excel */
async function descargarCopia(): Promise<string> {
  const todos: Orden[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('ordenes').select('*')
      .order('creado_at', { ascending: true }).range(desde, desde + 999);
    if (error) throw new Error(error.message);
    todos.push(...(data as Orden[]));
    if (!data || data.length < 1000) break;
  }
  const celda = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const segsTxt = (o: Orden) => Object.entries(o.segs || {})
    .map(([c, s]) => c + (s.retiradoAt ? ` (escaneada ${fT(s.retiradoAt)}${s.retiradoPor ? ' ' + s.retiradoPor : ''})` : ''))
    .join(' / ');
  const filas = [
    ['FECHA', 'VENDEDORA', 'CLIENTE', 'PEDIDO', 'BULTOS', 'ENVÍO', 'MONTO ENVÍO', 'NOTAS', 'SEGUIMIENTOS', 'ESTADO',
      'CARGADO', 'CARGÓ', 'IMPRESO', 'IMPRIMIÓ', 'PREPARADO', 'PREPARÓ', 'ENVIADO', 'ENVIÓ', 'PAGADO', 'SEGUIMIENTO PASADO', 'ID', 'DATOS SEGUIMIENTO (técnico)'],
    ...todos.map((o) => [
      fDate(o.fecha), o.vendedora, o.cliente, (o.items || []).join(' | '), o.bultos, o.envio, o.monto_envio == null ? '' : String(o.monto_envio).replace('.', ','), o.notas, segsTxt(o), EST[o.estado] || o.estado,
      fT(o.creado_at), o.creado_por, fT(o.impreso_at), o.impreso_por, fT(o.preparado_at), o.preparado_por,
      fT(o.despachado_at), o.despachado_por,
      o.pagado_at ? `${fT(o.pagado_at)} ${o.pagado_por || ''}`.trim() : '',
      o.seg_pasado_at ? `${fT(o.seg_pasado_at)} ${o.seg_pasado_por || ''}`.trim() : '', o.id, JSON.stringify(o.segs || {}),
    ]),
  ];
  // BOM + punto y coma: Excel en castellano lo abre bien, con acentos
  const csv = '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `copia-pedidos-broker-${hoy()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return `✓ Copia descargada: ${plural(todos.length, 'pedido', 'pedidos')}. Guardala en Drive o en un pendrive.`;
}

export default function Tablero() {
  const { lista, setDetalle, status } = useStore();
  const [q, setQ] = useState('');
  const [fe, setFe] = useState('');
  const [dias, setDias] = useState(7);
  const [msg, setMsg] = useState('');
  const [bajando, setBajando] = useState(false);

  const copia = async () => {
    setBajando(true); setMsg('Preparando la copia…');
    try { setMsg(await descargarCopia()); }
    catch (e) { setMsg('No se pudo hacer la copia: ' + (e instanceof Error ? e.message : String(e))); }
    setBajando(false);
  };

  const rows = useMemo(() => {
    const k = key(q);
    // dias: 0 = todo, -1 = solo ayer, 1 / 7 / 30 = últimos días
    const ayer = daysAgo(1);
    const desde = dias > 0 ? daysAgo(dias - 1) : '';
    const enPeriodo = (f: string) => (dias === -1 ? f === ayer : !desde || f >= desde);
    return lista
      .filter((o) => (!fe || o.estado === fe) && enPeriodo(o.fecha) &&
        (!k || key([o.cliente, o.vendedora, ...(o.items || []), ...segsDe(o)].join(' ')).includes(k)))
      .sort((a, b) => b.creado_at.localeCompare(a.creado_at));
  }, [lista, q, fe, dias]);

  const copiarExcel = async () => {
    const txt = [
      'FECHA\tVENDEDORA\tCLIENTE\tPEDIDO\tBULTOS\tENVÍO\tSEGUIMIENTO\tESTADO\tPREPARADO\tENVIADO',
      ...rows.map((o) =>
        [fDate(o.fecha), o.vendedora, o.cliente, (o.items || []).join(' | '), o.bultos, o.envio, segsDe(o).join(' / '),
          EST[o.estado], fT(o.preparado_at), fT(o.despachado_at)].join('\t')),
    ].join('\n');
    setMsg((await copiar(txt)) ? `✓ Copiado: ${plural(rows.length, 'pedido', 'pedidos')}. Pegalo en Excel.` : 'No se pudo copiar.');
  };

  return (
    <>
    <Estadisticas />
    <section className="card">
      <h2>Todos los pedidos</h2>
      <p className="sub">Tocá un pedido para ver el detalle, quién lo hizo y a qué hora.</p>
      <div className="tools">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente, seguimiento, producto o vendedora…" />
        <select value={fe} onChange={(e) => setFe(e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          <option value="pendiente">Por preparar</option>
          <option value="preparado">Listo para retiro</option>
          <option value="despachado">Enviado / entregado</option>
          <option value="cancelado">Cancelado</option>
        </select>
        <select value={dias} onChange={(e) => setDias(+e.target.value)} aria-label="Período">
          <option value={1}>Hoy</option><option value={-1}>Ayer</option><option value={7}>7 días</option><option value={30}>30 días</option><option value={0}>Todo</option>
        </select>
        <button type="button" onClick={copiarExcel}>Copiar para Excel</button>
        <button type="button" onClick={copia} disabled={bajando} title="Baja un archivo con TODOS los pedidos, incluso los viejos">
          {bajando ? 'Descargando…' : '💾 Descargar copia de seguridad'}
        </button>
      </div>
      {msg && <p className="sub">{msg}</p>}
      <table className="stack">
        <thead><tr><th>Fecha</th><th>Cliente</th><th>Vendedora</th><th>Bultos</th><th>Seguimiento</th><th>Estado</th></tr></thead>
        <tbody>
          {rows.slice(0, 800).map((o) => (
            <tr key={o.id} onClick={() => setDetalle(o.id)}>
              <td data-l="Fecha" className="h">{fDate(o.fecha)}</td>
              <td data-l="Cliente"><b>{o.cliente}</b></td>
              <td data-l="Vendedora">{o.vendedora}</td>
              <td data-l="Bultos" className="n">{o.bultos}</td>
              <td data-l="Seguimiento" className="mono small">{segsDe(o).join(' / ')}</td>
              <td data-l="Estado"><span className={`pill ${o.estado}`}>{EST[o.estado]}</span> <TBadge o={o} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="empty">{status === 'conectando' ? 'Cargando…' : lista.length ? 'Ningún pedido coincide.' : 'Todavía no hay pedidos. Empezá cargando uno en Logística.'}</div>}
    </section>
    </>
  );
}
