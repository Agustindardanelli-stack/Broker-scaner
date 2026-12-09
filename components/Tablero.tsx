'use client';
import { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { EST, copiar, daysAgo, fDate, fT, key, plural, segsDe } from '@/lib/utils';
import { TBadge } from './ui';

export default function Tablero() {
  const { lista, setDetalle, status } = useStore();
  const [q, setQ] = useState('');
  const [fe, setFe] = useState('');
  const [dias, setDias] = useState(7);
  const [msg, setMsg] = useState('');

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
        </select>
        <select value={dias} onChange={(e) => setDias(+e.target.value)} aria-label="Período">
          <option value={1}>Hoy</option><option value={-1}>Ayer</option><option value={7}>7 días</option><option value={30}>30 días</option><option value={0}>Todo</option>
        </select>
        <button type="button" onClick={copiarExcel}>Copiar para Excel</button>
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
  );
}
