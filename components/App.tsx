'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseConfigurado } from '@/lib/supabase';
import { StoreProvider, useStore } from '@/lib/store';
import { isToday } from '@/lib/utils';
import Login from './Login';
import Logistica from './Logistica';
import Deposito from './Deposito';
import Tablero from './Tablero';
import Andreani from './Andreani';
import Vendedoras, { esDeTablaVend } from './Vendedoras';
import Detalle from './Detalle';
import { Modal } from './ui';

const VISTAS = ['logistica', 'deposito', 'andreani', 'vendedoras', 'panel'] as const;
type Vista = (typeof VISTAS)[number];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setListo(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabaseConfigurado)
    return (
      <main className="login"><div className="card">
        <h1>Falta configurar Supabase</h1>
        <p>Copiá <code>.env.example</code> como <code>.env.local</code>, completá la URL y la anon key de tu proyecto y reiniciá con <code>npm run dev</code>.</p>
      </div></main>
    );
  if (!listo) return <main className="login"><p className="sub">Cargando…</p></main>;
  if (!session) return <Login />;
  return (
    <StoreProvider email={session.user.email || ''}>
      <Principal soloDeposito={session.user.app_metadata?.rol === 'deposito'} />
    </StoreProvider>
  );
}

function Principal({ soloDeposito }: { soloDeposito: boolean }) {
  const { lista, status, oper, setOper, confirmacion, cerrarConfirmacion } = useStore();
  const [vista, setVista] = useState<Vista>(soloDeposito ? 'deposito' : 'logistica');

  const leerHash = useCallback(() => {
    if (soloDeposito) { setVista('deposito'); return; }
    const h = window.location.hash.slice(1) as Vista;
    let guardada: string | null = null;
    try { guardada = localStorage.getItem('vista'); } catch {}
    const v = VISTAS.includes(h) ? h : VISTAS.includes(guardada as Vista) ? (guardada as Vista) : 'logistica';
    setVista(v);
    try { localStorage.setItem('vista', v); } catch {}
  }, [soloDeposito]);
  useEffect(() => {
    leerHash();
    window.addEventListener('hashchange', leerHash);
    return () => window.removeEventListener('hashchange', leerHash);
  }, [leerHash]);
  const irA = (v: string) => { window.location.hash = v; };

  const c = {
    logistica: lista.filter((o) => isToday(o.creado_at)).length,
    deposito: lista.filter((o) => o.estado === 'pendiente' || o.estado === 'preparado').length,
    andreani: '',
    vendedoras: lista.filter((o) => esDeTablaVend(o) && isToday(o.creado_at)).length,
    panel: lista.filter((o) => o.estado === 'despachado' && isToday(o.despachado_at)).length,
  };
  const todas: [Vista, string, string][] = [
    ['logistica', '1 · Logística', 'pedidos cargados hoy'],
    ['deposito', '2 · Depósito', 'por preparar'],
    ['andreani', 'Excel Andreani', 'paquetería'],
    ['vendedoras', 'Tania y Magali', 'envíos cargados hoy'],
    ['panel', 'Tablero', 'enviados hoy'],
  ];
  const est = todas.filter(([v]) => !soloDeposito || v === 'deposito');

  return (
    <>
      <header className="wrap">
        <div className="top">
          <h1>Broker · Pedidos y envíos<small>Logística carga → Depósito prepara y envía a Andreani</small></h1>
          <div className="op">
            <label htmlFor="oper">Quién usa esta compu</label>
            <input id="oper" value={oper === '—' ? '' : oper} onChange={(e) => setOper(e.target.value)} placeholder="Tu nombre" />
            <button type="button" className="ghost" onClick={() => supabase.auth.signOut()}>Salir</button>
          </div>
        </div>
        <nav className="belt" aria-label="Áreas">
          {est.map(([v, k, s]) => (
            <a key={v} className={`st ${vista === v ? 'on' : ''}`} data-v={v} href={'#' + v}>
              <span className="k"><i />{k}</span>
              <span className="n">{c[v]}</span>
              <span className="s">{s}</span>
            </a>
          ))}
        </nav>
        <div className="conn">
          {status === 'ok' ? '● Conectado · todas las áreas ven lo mismo en vivo' : status === 'error' ? '⚠ Problema de conexión. Recargá la página.' : 'Conectando…'}
        </div>
      </header>

      <main className="wrap">
        {vista === 'logistica' && !soloDeposito && <Logistica />}
        {vista === 'deposito' && <Deposito />}
        {vista === 'andreani' && !soloDeposito && <Andreani />}
        {vista === 'vendedoras' && !soloDeposito && <Vendedoras />}
        {vista === 'panel' && !soloDeposito && <Tablero />}
      </main>

      <Detalle irA={irA} soloVer={soloDeposito} />

      <Modal open={!!confirmacion} onClose={cerrarConfirmacion}>
        <p style={{ marginTop: 0, fontWeight: 700 }}>{confirmacion?.texto}</p>
        <div className="row">
          <span className="sp" />
          <button type="button" onClick={cerrarConfirmacion}>Cancelar</button>
          <button type="button" className="pri danger" onClick={async () => { const f = confirmacion?.fn; cerrarConfirmacion(); if (f) await f(); }}>Confirmar</button>
        </div>
      </Modal>
    </>
  );
}
