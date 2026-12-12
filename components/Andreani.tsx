'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  type Config, type FilaEnvio, type TipoEnvio, MAX_FILAS, cargarPlantilla, dniDesdeDoc, estadoDe, filasDePrueba, filasExcel,
  generarExcel, limpiarObs, nombreArchivo, opcionesDestino, revisar, separarCelular, sugerirPaquete,
} from '@/lib/andreani';
import { daysAgo, fT, plural } from '@/lib/utils';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/lib/store';

type Exportado = { clave: string; dni: string | null; exportado_at: string };

const EMPRESA = {
  mail: process.env.NEXT_PUBLIC_MAIL_EMPRESA || '',
  cel: process.env.NEXT_PUBLIC_CEL_EMPRESA || '',
};
const TIPOS: [TipoEnvio, string][] = [['domicilio', 'Paquetería · domicilio'], ['sucursal', 'Paquetería · sucursal'], ['bigger', 'Bigger (manual)']];
const COLOR = { ok: 'var(--ok)', warn: 'var(--dep)', error: 'var(--bad)' } as const;

export default function Andreani() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [plantilla, setPlantilla] = useState<ArrayBuffer | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [filas, setFilas] = useState<FilaEnvio[]>([]);
  const { oper } = useStore();
  const [desde, setDesde] = useState(daysAgo(7));
  const [trayendo, setTrayendo] = useState(false);
  const [tnDesconectado, setTnDesconectado] = useState(false);
  const [exportados, setExportados] = useState<Exportado[]>([]);
  const [verExportados, setVerExportados] = useState(false);

  // Pedidos ya exportados (últimos 120 días) para no duplicar y avisar si el cliente ya tuvo un envío
  useEffect(() => {
    supabase.from('andreani_exportados').select('clave,dni,exportado_at').gte('exportado_at', daysAgo(120))
      .then(({ data, error }) => { if (error) setErr('No se pudo leer qué pedidos ya se exportaron: ' + error.message); else setExportados(data || []); });
    const tn = new URLSearchParams(window.location.search).get('tn');
    if (tn) {
      setMsg(tn === 'ok' ? '✓ Tiendanube conectada.' : 'Tiendanube: ' + tn);
      history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
  }, []);
  const yaExportado = useMemo(() => new Map(exportados.map((e) => [e.clave, e])), [exportados]);
  const envioPorDni = useMemo(() => {
    const m = new Map<string, Exportado>();
    for (const e of exportados) if (e.dni && (!m.has(e.dni) || m.get(e.dni)!.exportado_at < e.exportado_at)) m.set(e.dni, e);
    return m;
  }, [exportados]);

  const traerTN = async () => {
    setTrayendo(true); setMsg(''); setTnDesconectado(false);
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/tiendanube/pedidos?desde=' + desde, { headers: { Authorization: 'Bearer ' + (data.session?.access_token || '') } });
      const j = await r.json().catch(() => ({}));
      if (r.status === 409) { setTnDesconectado(true); return; }
      if (!r.ok) { setMsg('Tiendanube: ' + (j.error || r.status)); return; }
      const nuevas = (j.filas as FilaEnvio[]);
      setFilas((l) => {
        const ids = new Set(l.map((f) => f.id));
        return [...l.filter((f) => f.origen !== 'PRUEBA'), ...nuevas.filter((f) => !ids.has(f.id)).map(completar)];
      });
      const ya = nuevas.filter((f) => yaExportado.has(f.pedido)).length;
      setMsg(`✓ Tiendanube: ${plural(new Set(nuevas.map((f) => f.pedido)).size, 'pedido', 'pedidos')}${ya ? ` (${ya} ya exportados, ocultos)` : ''}.`);
    } catch (e) { setMsg('Tiendanube: ' + (e instanceof Error ? e.message : String(e))); }
    finally { setTrayendo(false); }
  };

  useEffect(() => {
    cargarPlantilla()
      .then(({ buf, config }) => { setPlantilla(buf); setCfg(config); })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  /** Completa la localidad de Andreani según el CP, si todavía no está elegida */
  const completar = (f: FilaEnvio): FilaEnvio => {
    if (!cfg) return f;
    const n = f.paquete ? f : { ...f, paquete: sugerirPaquete(f.producto, cfg) };
    if (n.destino && cfg.destinos.includes(n.destino)) return n;
    const ops = opcionesDestino(cfg, n.cp, n.localidad, n.provincia);
    return { ...n, destino: ops[0] || '' };
  };
  const cambiar = (id: string, patch: Partial<FilaEnvio>) =>
    setFilas((l) => l.map((f) => {
      if (f.id !== id) return f;
      const n = { ...f, ...patch };
      if ('cp' in patch || 'localidad' in patch) n.destino = '';
      return completar(n);
    }));

  useEffect(() => { if (cfg) setFilas((l) => l.map(completar)); }, [cfg]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = verExportados ? filas : filas.filter((f) => !yaExportado.has(f.pedido));
  const ocultos = filas.length - visibles.length;
  const revisadas = useMemo(() => visibles.map((f) => {
    const av = revisar(f, cfg);
    const dni = dniDesdeDoc(f.doc).dni;
    const prev = dni ? envioPorDni.get(dni) : undefined;
    if (yaExportado.has(f.pedido)) av.unshift({ nivel: 'warn', texto: 'Ya exportado el ' + fT(yaExportado.get(f.pedido)!.exportado_at) });
    else if (prev && prev.clave !== f.pedido) av.push({ nivel: 'warn', texto: `Ya se le envió el ${fT(prev.exportado_at)}: ¿compra nueva?` });
    return { f, av };
  }), [visibles, cfg, yaExportado, envioPorDni]); // eslint-disable-line react-hooks/exhaustive-deps
  const listas = revisadas.filter(({ f, av }) => f.exportar && f.tipo !== 'bigger' && estadoDe(av) !== 'error').map(({ f }) => f);
  const conError = revisadas.filter(({ f, av }) => f.exportar && f.tipo !== 'bigger' && estadoDe(av) === 'error').length;
  const bigger = filas.filter((f) => f.tipo === 'bigger').length;

  const descargar = async () => {
    if (!plantilla || !listas.length) return;
    setMsg('');
    try {
      const blob = await generarExcel(plantilla, listas, EMPRESA);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = nombreArchivo();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      const claves = new Map(listas.map((f) => [f.pedido || f.id, f]));
      const regs = [...claves].map(([clave, f]) => ({ clave, origen: f.origen, cliente: `${f.nombre} ${f.apellido}`.trim(), dni: dniDesdeDoc(f.doc).dni || null, exportado_por: oper || null }));
      const { error } = await supabase.from('andreani_exportados').upsert(regs);
      if (!error) setExportados((l) => [...l.filter((e) => !claves.has(e.clave)), ...regs.map((r) => ({ clave: r.clave, dni: r.dni, exportado_at: new Date().toISOString() }))]);
      setMsg((error ? 'Ojo: el Excel se bajó pero no se pudo marcar como exportado (' + error.message + '). ' : '') + `✓ Descargado ${nombreArchivo()}: ${plural(listas.length, 'pedido', 'pedidos')}, ${plural(filasExcel(listas), 'fila', 'filas')}.`);
    } catch (e) { setMsg('No se pudo armar el Excel: ' + (e instanceof Error ? e.message : String(e))); }
  };

  const inp = (f: FilaEnvio, k: keyof FilaEnvio, label: string, w = 2, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className={`f ${w === 1 ? 'w1' : w === 3 ? 'w3' : w === 6 ? 'w6' : ''}`}>
      <label>{label}</label>
      <input value={String(f[k] ?? '')} onChange={(e) => cambiar(f.id, { [k]: k === 'bultos' ? Math.max(1, parseInt(e.target.value) || 1) : e.target.value })} {...extra} />
    </div>
  );

  return (
    <section>
      <div className="card">
        <div className="row">
          <h2>Excel Andreani · paquetería</h2><span className="sp" />
          <label className="sub" style={{ margin: 0 }}>Desde <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
          <button type="button" onClick={traerTN} disabled={!cfg || trayendo}>{trayendo ? 'Trayendo…' : 'Traer de Tiendanube'}</button>
          <button type="button" onClick={() => { setFilas(filasDePrueba().map(completar)); setMsg(''); }} disabled={!cfg}>Datos de prueba</button>
          <button type="button" className="pri" onClick={descargar} disabled={!listas.length}>
            Descargar Excel Paquetería ({plural(filasExcel(listas), 'fila', 'filas')})
          </button>
        </div>
        <p className="sub">
          Se llena la plantilla oficial de Andreani (una fila por bulto). Los pedidos en rojo no se exportan hasta corregirlos.
          Bigger se carga a mano en Andreani.
        </p>
        {err && <p className="sub" style={{ color: 'var(--bad)' }}>{err}</p>}
        {!cfg && !err && <p className="sub">Cargando la plantilla de Andreani…</p>}
        {cfg && <p className="sub small">Plantilla: {cfg.productos.length} paquetes guardados · {cfg.sucursales.length} sucursales · {cfg.destinos.length} localidades. Máximo {MAX_FILAS} filas por hoja.</p>}
        {(!EMPRESA.mail || !EMPRESA.cel) && <p className="sub small" style={{ color: 'var(--depI)' }}>Falta cargar el mail y/o celular de la empresa (NEXT_PUBLIC_MAIL_EMPRESA, NEXT_PUBLIC_CEL_EMPRESA): se usan cuando el cliente no tiene.</p>}
        {filas.length > 0 && (
          <p className="sub">
            {plural(listas.length, 'pedido listo', 'pedidos listos')}{conError ? ` · ${conError} con error` : ''}{bigger ? ` · ${bigger} Bigger (manual)` : ''}
          </p>
        )}
        {msg && <p className="sub">{msg}</p>}
        {tnDesconectado && <p className="sub">Tiendanube todavía no está conectada. <a href="/api/tiendanube/conectar">Conectar Tiendanube</a></p>}
        {ocultos > 0 && <p className="sub"><label><input type="checkbox" checked={verExportados} onChange={(e) => setVerExportados(e.target.checked)} /> Mostrar {plural(ocultos, 'pedido ya exportado', 'pedidos ya exportados')}</label></p>}
      </div>

      {cfg && <datalist id="lSuc">{cfg.sucursales.map((s) => <option key={s} value={s} />)}</datalist>}

      {revisadas.map(({ f, av }) => {
        const est = estadoDe(av);
        const ops = cfg && f.tipo === 'domicilio' ? opcionesDestino(cfg, f.cp, f.localidad, f.provincia) : [];
        const dni = dniDesdeDoc(f.doc).dni;
        const cel = separarCelular(f.tel);
        return (
          <div key={f.id} className="card" style={{ borderLeft: `6px solid ${COLOR[est]}`, opacity: f.exportar || f.tipo === 'bigger' ? 1 : 0.55 }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={f.exportar && f.tipo !== 'bigger'} disabled={f.tipo === 'bigger'} onChange={(e) => cambiar(f.id, { exportar: e.target.checked })} />
                <b>{f.nombre} {f.apellido}</b>
              </label>
              <span className="tb">{f.origen}</span>
              {f.pedido && <span className="sub mono small" style={{ margin: 0 }}>{f.pedido}</span>}
              <span className="sp" />
              <select value={f.tipo} onChange={(e) => cambiar(f.id, { tipo: e.target.value as TipoEnvio })} aria-label="Tipo de envío">
                {TIPOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <p className="sub small" style={{ marginTop: 0 }}>Compró: {f.producto || '—'}</p>
            <div className="row" style={{ marginBottom: 10 }}>
              {est === 'ok' && <span className="tb ok">✓ OK</span>}
              {av.map((a) => <span key={a.texto} className={`tb ${a.nivel === 'error' ? 'bad' : 'pend'}`}>{a.texto}</span>)}
            </div>
            {f.tipo !== 'bigger' && (
              <div className="grid">
                <div className="f">
                  <label>Paquete guardado</label>
                  <select value={f.paquete} onChange={(e) => cambiar(f.id, { paquete: e.target.value })}>
                    <option value="">— Elegí —</option>
                    {cfg?.productos.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                {inp(f, 'bultos', 'Bultos', 1, { type: 'number', min: 1, max: 99 })}
                {inp(f, 'nombre', 'Nombre', 1)}{inp(f, 'apellido', 'Apellido', 2)}
                {inp(f, 'doc', `DNI${dni && dni !== f.doc.replace(/\D/g, '') ? ' → ' + dni : ''}`, 2)}
                {inp(f, 'email', 'Email', 2)}
                {inp(f, 'tel', `Celular${cel ? ` → (${cel.cod}) ${cel.num}` : ''}`, 2)}
                {f.tipo === 'domicilio' ? (
                  <>
                    {inp(f, 'calle', 'Calle', 3)}{inp(f, 'numero', 'Número', 1)}{inp(f, 'piso', 'Piso', 1)}{inp(f, 'depto', 'Depto', 1)}
                    {inp(f, 'cp', 'CP', 1)}{inp(f, 'localidad', 'Localidad (del pedido)', 2)}
                    <div className="f w3">
                      <label>Provincia / Localidad / CP (Andreani)</label>
                      <select value={f.destino} onChange={(e) => cambiar(f.id, { destino: e.target.value })}>
                        <option value="">{ops.length ? '— Elegí —' : 'No hay localidades para ese CP'}</option>
                        {ops.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div className="f w6">
                      <label>Observaciones {f.obs && <span className="sub small">→ {limpiarObs(f.obs) || '(vacío)'}</span>}</label>
                      <input value={f.obs} onChange={(e) => cambiar(f.id, { obs: e.target.value })} />
                    </div>
                  </>
                ) : (
                  <div className="f w3">
                    <label>Sucursal Andreani</label>
                    <input list="lSuc" value={f.sucursal} onChange={(e) => cambiar(f.id, { sucursal: e.target.value })} placeholder="Escribí y elegí de la lista" />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!filas.length && cfg && <div className="card empty">Todavía no hay pedidos. Tocá “Cargar datos de prueba” para probar el Excel.</div>}
    </section>
  );
}
