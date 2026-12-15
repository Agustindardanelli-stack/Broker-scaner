/**
 * Solo para rutas de servidor (app/api/...). Nunca importar desde un componente.
 * Usa la service role key de Supabase, que saltea los permisos: no tiene que llegar al navegador.
 */
import 'server-only';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const service = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const admin = () => {
  if (!url || !service) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno');
  return createClient(url, service, { auth: { persistSession: false } });
};

/** Revisa que quien llama sea un usuario logueado que no sea de depósito */
export async function usuarioLogistica(req: Request): Promise<{ email: string } | Response> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ error: 'Tenés que iniciar sesión' }, { status: 401 });
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) return Response.json({ error: 'Sesión vencida: volvé a entrar' }, { status: 401 });
  if (data.user.app_metadata?.rol === 'deposito') return Response.json({ error: 'Sin permiso' }, { status: 403 });
  return { email: data.user.email || '' };
}

export async function leerIntegracion<T = Record<string, unknown>>(proveedor: string): Promise<T | null> {
  const { data, error } = await admin().from('integraciones').select('datos').eq('proveedor', proveedor).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.datos as T) || null;
}

export async function guardarIntegracion(proveedor: string, datos: Record<string, unknown>) {
  const { error } = await admin().from('integraciones')
    .upsert({ proveedor, datos, actualizado_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Error de una ruta → respuesta JSON con el motivo (nunca un 500 sin texto) */
export const fallo = (e: unknown, status = 500) =>
  Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
