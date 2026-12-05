'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { NuevaOrden, Orden } from './types';
import { daysAgo } from './utils';

type Status = 'conectando' | 'ok' | 'error';

type Store = {
  ords: Map<string, Orden>;
  lista: Orden[];
  codeIdx: Map<string, string>;
  status: Status;
  oper: string;
  setOper: (s: string) => void;
  crear: (b: NuevaOrden) => Promise<string | null>;
  actualizar: (id: string, patch: Partial<Orden>) => Promise<string | null>;
  borrar: (id: string) => Promise<string | null>;
  detalle: string | null;
  setDetalle: (id: string | null) => void;
  confirmar: (texto: string, fn: () => void | Promise<void>) => void;
  confirmacion: { texto: string; fn: () => void | Promise<void> } | null;
  cerrarConfirmacion: () => void;
  editar: Orden | null;
  setEditar: (o: Orden | null) => void;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
};

function errMsg(e: { message?: string; code?: string } | null) {
  if (!e) return null;
  if (e.code === '42501' || /row-level security/i.test(e.message || '')) return 'Tu usuario no tiene permiso para guardar.';
  return 'No se pudo guardar: ' + (e.message || 'revisá la conexión');
}

export function StoreProvider({ children, email }: { children: ReactNode; email: string }) {
  const [ords, setOrds] = useState<Map<string, Orden>>(new Map());
  const [status, setStatus] = useState<Status>('conectando');
  const [oper, setOperState] = useState('');
  const [detalle, setDetalle] = useState<string | null>(null);
  const [confirmacion, setConf] = useState<Store['confirmacion']>(null);
  const [editar, setEditar] = useState<Orden | null>(null);

  useEffect(() => {
    let v = '';
    try { v = localStorage.getItem('oper') || ''; } catch {}
    setOperState(v || email.split('@')[0]);
  }, [email]);
  const setOper = (s: string) => {
    setOperState(s);
    try { localStorage.setItem('oper', s); } catch {}
  };

  const poner = useCallback((o: Orden) => setOrds((prev) => new Map(prev).set(o.id, o)), []);

  // Carga inicial + tiempo real
  useEffect(() => {
    let vivo = true;
    const cargar = async () => {
      const { data, error } = await supabase
        .from('ordenes')
        .select('*')
        .or(`fecha.gte.${daysAgo(120)},estado.neq.despachado`)
        .order('creado_at', { ascending: false })
        .limit(3000);
      if (!vivo) return;
      if (error) { setStatus('error'); return; }
      setOrds(new Map((data as Orden[]).map((o) => [o.id, o])));
      setStatus('ok');
    };
    cargar();
    const canal = supabase
      .channel('ordenes-en-vivo')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ordenes' }, (p) => {
        setOrds((prev) => {
          const m = new Map(prev);
          if (p.eventType === 'DELETE') m.delete((p.old as { id: string }).id);
          else m.set((p.new as Orden).id, p.new as Orden);
          return m;
        });
      })
      .subscribe((estado) => {
        const s = String(estado);
        if (s === 'SUBSCRIBED') cargar();
        if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') setStatus('error');
      });
    const alVolver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vivo = false;
      supabase.removeChannel(canal);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);

  const crear = useCallback(async (b: NuevaOrden) => {
    const { data, error } = await supabase
      .from('ordenes')
      .insert({ ...b, segs: b.segs || {}, estado: 'pendiente', creado_por: oper || null })
      .select()
      .single();
    if (data) poner(data as Orden);
    return errMsg(error);
  }, [oper, poner]);

  const actualizar = useCallback(async (id: string, patch: Partial<Orden>) => {
    const { data, error } = await supabase.from('ordenes').update(patch).eq('id', id).select().single();
    if (data) poner(data as Orden);
    return errMsg(error);
  }, [poner]);

  const borrar = useCallback(async (id: string) => {
    const { error } = await supabase.from('ordenes').delete().eq('id', id);
    if (!error) setOrds((prev) => { const m = new Map(prev); m.delete(id); return m; });
    return errMsg(error);
  }, []);

  const lista = useMemo(() => Array.from(ords.values()), [ords]);
  const codeIdx = useMemo(() => {
    const m = new Map<string, string>();
    lista.forEach((o) => Object.keys(o.segs || {}).forEach((c) => m.set(c, o.id)));
    return m;
  }, [lista]);

  const value: Store = {
    ords, lista, codeIdx, status, oper: oper || '—', setOper,
    crear, actualizar, borrar,
    detalle, setDetalle,
    confirmar: (texto, fn) => setConf({ texto, fn }),
    confirmacion, cerrarConfirmacion: () => setConf(null),
    editar, setEditar,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
