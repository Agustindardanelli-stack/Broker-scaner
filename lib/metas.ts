'use client';
/**
 * Meta semanal de ventas de cada vendedora. Se guarda en la tabla "ajustes" (supabase/ajustes.sql)
 * para que se pueda cambiar desde la app. Si la tabla todavía no existe, se usa la meta por defecto.
 */
import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export const META_POR_DEFECTO = 12_000_000;
export type Metas = Record<string, number>;

let metas: Metas = {};
let cargadas = false;
const oyentes = new Set<(m: Metas) => void>();
const avisar = () => oyentes.forEach((f) => f({ ...metas }));

async function cargar() {
  const { data } = await supabase.from('ajustes').select('valor').eq('clave', 'metas').maybeSingle();
  if (data?.valor && typeof data.valor === 'object') metas = data.valor as Metas;
  cargadas = true;
  avisar();
}

/** Las metas, compartidas entre pantallas (si se cambia en una, se ve en la otra) */
export function useMetas() {
  const [m, setM] = useState<Metas>(metas);
  useEffect(() => {
    oyentes.add(setM);
    if (!cargadas) cargar().catch(() => { cargadas = true; });
    return () => { oyentes.delete(setM); };
  }, []);
  return m;
}

export const metaDe = (m: Metas, vendedora: string) => {
  const n = Number(m[vendedora]);
  return Number.isFinite(n) && n > 0 ? n : META_POR_DEFECTO;
};

/** Guarda la meta de una vendedora. Devuelve un error para mostrar, o null si salió bien. */
export async function guardarMeta(vendedora: string, valor: number, por: string): Promise<string | null> {
  const nuevas = { ...metas, [vendedora]: valor };
  const { error } = await supabase.from('ajustes')
    .upsert({ clave: 'metas', valor: nuevas, actualizado_at: new Date().toISOString(), actualizado_por: por || null });
  if (error) {
    if (/ajustes|relation|schema cache/i.test(error.message)) return 'Falta correr supabase/ajustes.sql en Supabase.';
    return error.message;
  }
  metas = nuevas;
  avisar();
  return null;
}
