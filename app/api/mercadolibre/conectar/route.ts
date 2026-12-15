import { fallo, usuarioLogistica } from '@/lib/servidor';
import { urlConectar } from '@/lib/mercadolibre';

export const dynamic = 'force-dynamic';

// POST → URL de Mercado Libre para autorizar la app. Solo para usuarios logueados que no sean de depósito.
export async function POST(req: Request) {
  try {
    const u = await usuarioLogistica(req);
    if (u instanceof Response) return u;
    return Response.json({ url: urlConectar(new URL(req.url).origin) });
  } catch (e) { return fallo(e); }
}
