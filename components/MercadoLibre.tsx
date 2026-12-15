'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fT } from '@/lib/utils';

type Estado = {
  configurado: boolean; conectado: boolean; nickname?: string | null; error?: string | null;
  ultimaSync?: string | null; ultimaSyncDetalle?: string | null; avisosConError?: number; ultimoError?: string | null;
};

async function api(path: string, method: 'GET' | 'POST' = 'GET') {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(path, { method, headers: { Authorization: 'Bearer ' + (data.session?.access_token || '') } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}

/** Barra de Mercado Libre en Logística: conectar, estado de la conexión y sincronizar a mano */
export default function MercadoLibre() {
  const [est, setEst] = useState<Estado | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const cargar = useCallback(() => api('/api/mercadolibre/estado').then(setEst).catch((e) => setMsg('Mercado Libre: ' + e.message)), []);
  useEffect(() => {
    cargar();
    const ml = new URLSearchParams(window.location.search).get('ml');
    if (ml) {
      setMsg(ml === 'ok' ? '✓ Mercado Libre conectado. Las ventas nuevas van a entrar solas.' : 'Mercado Libre: ' + ml);
      history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
  }, [cargar]);

  const conectar = async () => {
    setBusy(true);
    try { window.location.href = (await api('/api/mercadolibre/conectar', 'POST')).url; }
    catch (e) { setMsg('Mercado Libre: ' + (e instanceof Error ? e.message : String(e))); setBusy(false); }
  };
  const sincronizar = async () => {
    setBusy(true); setMsg('');
    try { setMsg('✓ Sincronizado: ' + (await api('/api/mercadolibre/sincronizar', 'POST')).detalle); }
    catch (e) { setMsg('Mercado Libre: ' + (e instanceof Error ? e.message : String(e))); }
    finally { setBusy(false); cargar(); }
  };

  if (est && !est.configurado) return null; // sin ML_APP_ID / ML_CLIENT_SECRET no se muestra nada
  return (
    <div className="card">
      <div className="row">
        <h2>Mercado Libre</h2>
        <span className="sub" style={{ margin: 0 }}>
          {!est ? 'Revisando…'
            : est.conectado ? <>● Conectado{est.nickname ? ` como ${est.nickname}` : ''}{est.ultimaSync ? ` · última revisión ${fT(est.ultimaSync)}` : ''}</>
            : est.error || 'No conectado'}
        </span>
        <span className="sp" />
        {est?.conectado && <button type="button" onClick={sincronizar} disabled={busy}>{busy ? 'Sincronizando…' : 'Sincronizar ahora'}</button>}
        {est && !est.conectado && <button type="button" className="pri" onClick={conectar} disabled={busy}>Conectar Mercado Libre</button>}
      </div>
      {!!est?.avisosConError && (
        <p className="sub small" style={{ color: 'var(--bad)' }}>
          {est.avisosConError} aviso(s) de Mercado Libre con error: se reintentan solos. Último: {est.ultimoError}
        </p>
      )}
      {msg && <p className="sub">{msg}</p>}
    </div>
  );
}
