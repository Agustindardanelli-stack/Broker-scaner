import { fallo, usuarioLogistica } from '@/lib/servidor';
import { config, estado } from '@/lib/mercadolibre';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  // Sin la app de ML configurada no hay nada que mostrar (y no hace falta la service role key)
  if (!config().appId || !config().secret) return Response.json({ configurado: false, conectado: false });
  try {
    const u = await usuarioLogistica(req);
    if (u instanceof Response) return u;
    return Response.json(await estado());
  } catch (e) { return fallo(e); }
}
