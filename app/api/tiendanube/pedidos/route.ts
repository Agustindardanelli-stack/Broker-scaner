import { leerIntegracion, usuarioLogistica } from '@/lib/servidor';
import { type TnCred, traerPedidos } from '@/lib/tiendanube';

export const dynamic = 'force-dynamic';

// GET /api/tiendanube/pedidos?desde=YYYY-MM-DD → filas para el Excel de Andreani
export async function GET(req: Request) {
  const u = await usuarioLogistica(req);
  if (u instanceof Response) return u;
  try {
    const cred = await leerIntegracion<TnCred>('tiendanube');
    if (!cred?.access_token) return Response.json({ error: 'no_conectado' }, { status: 409 });
    const desde = new URL(req.url).searchParams.get('desde') || '';
    return Response.json({ filas: await traerPedidos(cred, /^\d{4}-\d{2}-\d{2}$/.test(desde) ? desde : '') });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
