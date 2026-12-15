import { conectar, stateValido } from '@/lib/mercadolibre';

export const dynamic = 'force-dynamic';

// Mercado Libre vuelve acá con ?code=…&state=… después de autorizar
export async function GET(req: Request) {
  const u = new URL(req.url);
  const volver = (txt: string) => Response.redirect(new URL(`/?ml=${encodeURIComponent(txt)}#logistica`, req.url), 302);
  const code = u.searchParams.get('code');
  if (!code) return volver(u.searchParams.get('error_description') || 'Mercado Libre no mandó el código');
  if (!stateValido(u.searchParams.get('state'))) return volver('El enlace venció o no salió de esta app: tocá "Conectar Mercado Libre" de nuevo');
  try {
    return volver(await conectar(code, u.origin));
  } catch (e) {
    return volver('No se pudo guardar la conexión: ' + (e instanceof Error ? e.message : String(e)));
  }
}
