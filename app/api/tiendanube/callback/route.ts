import { guardarIntegracion } from '@/lib/servidor';
import { UA } from '@/lib/tiendanube';

// Tiendanube vuelve acá con ?code=… después de autorizar: se cambia por la clave de la tienda y se guarda
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get('code');
  const volver = (txt: string) => Response.redirect(new URL(`/?tn=${encodeURIComponent(txt)}#andreani`, req.url), 302);
  if (!code) return volver('Tiendanube no mandó el código');
  const { TN_APP_ID, TN_CLIENT_SECRET, TN_STORE_ID } = process.env;
  if (!TN_APP_ID || !TN_CLIENT_SECRET || !TN_STORE_ID) return volver('Faltan TN_APP_ID / TN_CLIENT_SECRET / TN_STORE_ID en Vercel');
  const r = await fetch('https://www.tiendanube.com/apps/authorize/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ client_id: TN_APP_ID, client_secret: TN_CLIENT_SECRET, grant_type: 'authorization_code', code }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; user_id?: number | string; error_description?: string };
  if (!r.ok || !j.access_token || !j.user_id) return volver('No se pudo conectar: ' + (j.error_description || r.status));
  // Solo se acepta la tienda de Broker (así nadie puede conectar otra tienda en su lugar)
  if (String(j.user_id) !== String(TN_STORE_ID)) return volver('Esa no es la tienda de Broker');
  try {
    await guardarIntegracion('tiendanube', { access_token: j.access_token, store_id: String(j.user_id) });
  } catch (e) {
    return volver('No se pudo guardar la conexión: ' + (e instanceof Error ? e.message : String(e)));
  }
  return volver('ok');
}
