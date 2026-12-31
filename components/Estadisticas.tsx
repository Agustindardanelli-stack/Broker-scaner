'use client';
import { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import type { Orden } from '@/lib/types';
import { daysAgo, esAndreani, esBigger, hoy, plural, up, ymd } from '@/lib/utils';

type Per = '7' | '30' | 'mes' | '90';
const PERIODOS: [Per, string][] = [['7', '7 días'], ['30', '30 días'], ['mes', 'Este mes'], ['90', '90 días']];

/** "ML FLEX" → "ML Flex", "MAGA" → "Magali"… (el canal se escribe a mano en Logística) */
function canal(v: string) {
  const s = up(v);
  if (!s) return 'Sin canal';
  if (s.startsWith('ML FLEX') || s === 'FLEX') return 'ML Flex';
  if (s === 'ML' || s.startsWith('MERCADO')) return 'Mercado Libre';
  if (s === 'TN' || s.startsWith('TIENDA')) return 'Tiendanube';
  if (s.startsWith('MAGA')) return 'Magali';
  if (s.startsWith('TANIA')) return 'Tania';
  return s.charAt(0) + s.slice(1).toLowerCase();
}
function transporte(o: Orden) {
  if (esBigger(o)) return 'Andreani Bigger';
  if (esAndreani(o.envio)) return 'Andreani paquetería';
  const e = up(o.envio);
  if (e.includes('FLEX')) return 'Mercado Envíos Flex';
  if (e.startsWith('MERCADO')) return 'Mercado Envíos';
  if (e.startsWith('RETIRA')) return 'Retira en local';
  return 'Otro transporte';
}
/** "2 KIT REVESTIK PISOS X 30KG, COLOR – CAFÉ…" → ["KIT REVESTIK PISOS X 30KG", 2] */
function producto(item: string): [string, number] {
  const m = item.trim().match(/^(\d+)\s+(.+)$/);
  const cant = m ? Math.min(999, parseInt(m[1])) : 1;
  const nombre = (m ? m[2] : item).split(/,|\s[–-]\s/)[0].trim();
  return [nombre || item, cant];
}

type Fila = { nombre: string; pedidos: number; bultos: number };
/** Agrupa, ordena de mayor a menor y junta lo que pasa de `max` en "Otros" */
function agrupar(l: Orden[], por: (o: Orden) => string, max = 7): Fila[] {
  const m = new Map<string, Fila>();
  for (const o of l) {
    const k = por(o);
    const f = m.get(k) || { nombre: k, pedidos: 0, bultos: 0 };
    f.pedidos++; f.bultos += o.bultos || 0;
    m.set(k, f);
  }
  const t = [...m.values()].sort((a, b) => b.pedidos - a.pedidos || a.nombre.localeCompare(b.nombre));
  if (t.length <= max) return t;
  const resto = t.slice(max - 1);
  return [...t.slice(0, max - 1), { nombre: `Otros (${resto.length})`, pedidos: resto.reduce((s, f) => s + f.pedidos, 0), bultos: resto.reduce((s, f) => s + f.bultos, 0) }];
}

/** "+18% vs …" comparando con el período anterior del mismo largo */
function variacion(ahora: number, antes: number, contra: string) {
  if (!antes) return ahora ? `nuevo vs ${contra}` : '';
  const v = Math.round(((ahora - antes) / antes) * 100);
  return `${v > 0 ? '▲ +' : v < 0 ? '▼ ' : '= '}${v}% vs ${contra} (${antes})`;
}
/** Horas → "5 h" / "1 d 3 h" */
function duracion(h: number) {
  if (h < 1) return Math.round(h * 60) + ' min';
  if (h < 24) return h.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' h';
  const d = Math.floor(h / 24);
  return `${d} d ${Math.round(h - d * 24)} h`;
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const fechaCorta = (ymd: string) => { const [, m, d] = ymd.split('-'); return `${d}/${m}`; };
const diaSemana = (ymd: string) => DIAS[new Date(ymd + 'T12:00:00').getDay()];

/** Barras horizontales: una sola serie, el valor escrito al final de cada barra */
function Barras({ titulo, filas, unidad, total }: { titulo: string; filas: Fila[]; unidad: [string, string]; total: number }) {
  const max = Math.max(1, ...filas.map((f) => f.pedidos));
  return (
    <figure className="viz">
      <figcaption><b>{titulo}</b></figcaption>
      {filas.length ? (
        <div className="hb" role="table" aria-label={titulo}>
          {filas.map((f) => (
            <div key={f.nombre} className="hbr" role="row" title={`${f.nombre}: ${plural(f.pedidos, unidad[0], unidad[1])}${unidad[0] === 'pedido' ? ' · ' + plural(f.bultos, 'bulto', 'bultos') : ''}`}>
              <span className="hbl" role="rowheader">{f.nombre}</span>
              <span className="hbt" role="cell" aria-label={`${f.pedidos} ${unidad[1]}, ${Math.round((f.pedidos / total) * 100)}%`}>
                <i style={{ width: `${(f.pedidos / max) * 100}%` }} />
                <span className="hbv">{f.pedidos} <small>· {Math.round((f.pedidos / total) * 100)}%</small></span>
              </span>
            </div>
          ))}
        </div>
      ) : <div className="empty">Sin datos en este período.</div>}
    </figure>
  );
}

export default function Estadisticas() {
  const { lista } = useStore();
  const [per, setPer] = useState<Per>('30');
  const [hover, setHover] = useState<number | null>(null);
  const [tabla, setTabla] = useState(false);

  const desde = per === 'mes' ? hoy().slice(0, 8) + '01' : daysAgo(Number(per) - 1);
  const datos = useMemo(() => {
    const enPer = lista.filter((o) => o.fecha >= desde && o.fecha <= hoy());
    const l = enPer.filter((o) => o.estado !== 'cancelado');
    // Un renglón por día, con los días sin pedidos en cero
    const dias: { dia: string; pedidos: number; bultos: number }[] = [];
    for (let d = new Date(desde + 'T12:00:00'); d <= new Date(hoy() + 'T12:00:00'); d.setDate(d.getDate() + 1)) {
      const k = d.toISOString().slice(0, 10);
      const del = l.filter((o) => o.fecha === k);
      dias.push({ dia: k, pedidos: del.length, bultos: del.reduce((s, o) => s + (o.bultos || 0), 0) });
    }
    const prods = new Map<string, Fila>();
    for (const o of l) for (const it of o.items || []) {
      const [nombre, cant] = producto(it);
      const f = prods.get(nombre) || { nombre, pedidos: 0, bultos: 0 };
      f.pedidos += cant; f.bultos += cant;
      prods.set(nombre, f);
    }
    const topProd = [...prods.values()].sort((a, b) => b.pedidos - a.pedidos).slice(0, 8);
    const canales = agrupar(l, (o) => canal(o.vendedora));
    // Período anterior del mismo largo (para "este mes": el mes pasado hasta el mismo día)
    let pDesde: string, pHasta: string, contra: string;
    if (per === 'mes') {
      const d = new Date(desde + 'T12:00:00'); d.setMonth(d.getMonth() - 1);
      const h = new Date(hoy() + 'T12:00:00'); h.setMonth(h.getMonth() - 1);
      pDesde = ymd(d); pHasta = ymd(h); contra = 'mes pasado';
    } else {
      const n = Number(per);
      pDesde = daysAgo(2 * n - 1); pHasta = daysAgo(n); contra = n * 2 <= 120 ? `${n} días anteriores` : '';
    }
    const antes = lista.filter((o) => o.fecha >= pDesde && o.fecha <= pHasta && o.estado !== 'cancelado');
    // Cuánto tarda un pedido desde que se carga hasta que sale
    const tiempos = l.filter((o) => o.despachado_at).map((o) => (new Date(o.despachado_at!).getTime() - new Date(o.creado_at).getTime()) / 3_600_000).filter((h) => h >= 0 && h < 24 * 30).sort((a, b) => a - b);
    const mediana = tiempos.length ? tiempos[Math.floor(tiempos.length / 2)] : null;
    const enElDia = tiempos.filter((h) => h < 24).length;
    return {
      antes: { pedidos: antes.length, bultos: antes.reduce((s, o) => s + (o.bultos || 0), 0), contra },
      mediana, enElDia, despachados: tiempos.length,
      l, dias, canales, transportes: agrupar(l, transporte), topProd,
      unidades: [...prods.values()].reduce((s, f) => s + f.pedidos, 0),
      bultos: l.reduce((s, o) => s + (o.bultos || 0), 0),
      cancelados: enPer.length - l.length,
      mejorDia: dias.reduce((a, b) => (b.pedidos > a.pedidos ? b : a), dias[0]),
    };
  }, [lista, desde, per]);

  const { l, dias, canales, transportes, topProd, bultos, cancelados, mejorDia, unidades, antes, mediana, enElDia, despachados } = datos;
  const maxDia = Math.max(1, ...dias.map((d) => d.pedidos));
  const promedio = dias.length ? l.length / dias.length : 0;
  const cada = Math.ceil(dias.length / 10); // cuántas etiquetas de fecha mostrar abajo
  const h = hover == null ? null : dias[hover];

  return (
    <section className="card est">
      <div className="row">
        <h2 style={{ margin: 0 }}>Ventas</h2><span className="sp" />
        <div className="chips">
          {PERIODOS.map(([p, t]) => <button key={p} type="button" className={per === p ? 'on' : ''} onClick={() => setPer(p)}>{t}</button>)}
        </div>
      </div>
      <p className="sub" style={{ margin: '4px 0 0' }}>Por fecha del pedido. Los cancelados no se cuentan{cancelados ? ` (${cancelados} en este período)` : ''}.</p>

      <div className="kpis">
        <div className="kpi"><span className="k">PEDIDOS</span><span className="n">{l.length}</span><span className="s">{promedio.toLocaleString('es-AR', { maximumFractionDigits: 1 })} por día</span>{antes.contra && (antes.pedidos || l.length) ? <span className="s">{variacion(l.length, antes.pedidos, antes.contra)}</span> : null}</div>
        <div className="kpi"><span className="k">BULTOS</span><span className="n">{bultos}</span><span className="s">{l.length ? (bultos / l.length).toLocaleString('es-AR', { maximumFractionDigits: 1 }) : 0} por pedido</span>{antes.contra && (antes.bultos || bultos) ? <span className="s">{variacion(bultos, antes.bultos, antes.contra)}</span> : null}</div>
        <div className="kpi" title="La mitad de los pedidos salió en menos de este tiempo, desde que se cargó"><span className="k">TARDA EN SALIR</span><span className="n" style={{ fontSize: 28 }}>{mediana == null ? '—' : duracion(mediana)}</span><span className="s">{despachados ? `${Math.round((enElDia / despachados) * 100)}% sale en menos de 24 h` : 'Todavía no salió ninguno'}</span></div>
        <div className="kpi"><span className="k">CANAL QUE MÁS VENDIÓ</span><span className="n" style={{ fontSize: 28 }}>{canales[0]?.nombre || '—'}</span><span className="s">{canales[0] ? `${plural(canales[0].pedidos, 'pedido', 'pedidos')} · ${Math.round((canales[0].pedidos / l.length) * 100)}%` : ''}</span></div>
        <div className="kpi"><span className="k">MEJOR DÍA</span><span className="n" style={{ fontSize: 28 }}>{mejorDia?.pedidos ? `${diaSemana(mejorDia.dia)} ${fechaCorta(mejorDia.dia)}` : '—'}</span><span className="s">{mejorDia?.pedidos ? plural(mejorDia.pedidos, 'pedido', 'pedidos') : ''}</span></div>
      </div>

      <figure className="viz">
        <figcaption>
          <b>Pedidos por día</b>
          <button type="button" className="ghost" onClick={() => setTabla((t) => !t)} style={{ minHeight: 36, fontSize: 14 }}>{tabla ? 'Ver gráfico' : 'Ver como tabla'}</button>
        </figcaption>
        {tabla ? (
          <div style={{ overflowX: 'auto', maxHeight: 320 }}>
            <table>
              <thead><tr><th>Día</th><th className="n">Pedidos</th><th className="n">Bultos</th></tr></thead>
              <tbody>{dias.map((d) => <tr key={d.dia}><td>{diaSemana(d.dia)} {fechaCorta(d.dia)}</td><td className="n">{d.pedidos}</td><td className="n">{d.bultos}</td></tr>)}</tbody>
            </table>
          </div>
        ) : (
          <div className="cols" onMouseLeave={() => setHover(null)}>
            <div className="yax"><span>{maxDia}</span><span>{Math.round(maxDia / 2)}</span><span>0</span></div>
            <div className="plot">
              <div className="gl"><i /><i /><i /></div>
              {h && (
                <div className="tip" style={{ left: `${((hover! + 0.5) / dias.length) * 100}%` }}>
                  <b>{diaSemana(h.dia)} {fechaCorta(h.dia)}</b>{plural(h.pedidos, 'pedido', 'pedidos')} · {plural(h.bultos, 'bulto', 'bultos')}
                </div>
              )}
              <div className="bars">
                {dias.map((d, i) => (
                  <div key={d.dia} className={`c ${hover === i ? 'on' : ''}`} tabIndex={0}
                    aria-label={`${diaSemana(d.dia)} ${fechaCorta(d.dia)}: ${plural(d.pedidos, 'pedido', 'pedidos')}, ${plural(d.bultos, 'bulto', 'bultos')}`}
                    onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                    <i style={{ height: `${(d.pedidos / maxDia) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div className="xax">{dias.map((d, i) => <span key={d.dia}>{i % cada === 0 ? fechaCorta(d.dia) : ''}</span>)}</div>
            </div>
          </div>
        )}
      </figure>

      <div className="vizrow">
        <Barras titulo="¿Por dónde entraron los pedidos?" filas={canales} unidad={['pedido', 'pedidos']} total={Math.max(1, l.length)} />
        <Barras titulo="¿Cómo se enviaron?" filas={transportes} unidad={['pedido', 'pedidos']} total={Math.max(1, l.length)} />
      </div>
      <Barras titulo="Productos más vendidos (unidades)" filas={topProd} unidad={['unidad', 'unidades']} total={Math.max(1, unidades)} />
    </section>
  );
}
