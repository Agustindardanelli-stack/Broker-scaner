import { timingSafeEqual } from 'node:crypto';
import { fallo, usuarioLogistica } from '@/lib/servidor';
import { sincronizar } from '@/lib/mercadolibre';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const esCron = (req: Request) => {
  const s = process.env.CRON_SECRET;
  if (!s) return false;
  const a = Buffer.from(req.headers.get('authorization') || ''), b = Buffer.from(`Bearer ${s}`);
  return a.length === b.length && timingSafeEqual(a, b);
};

// GET: control diario de Vercel Cron (manda "Authorization: Bearer CRON_SECRET")
export async function GET(req: Request) {
  if (!esCron(req)) return Response.json({ error: 'Sin permiso' }, { status: 401 });
  try { return Response.json(await sincronizar(48)); } catch (e) { return fallo(e); }
}

// POST: botón "Sincronizar ahora" en Logística
export async function POST(req: Request) {
  try {
    const u = await usuarioLogistica(req);
    if (u instanceof Response) return u;
    return Response.json(await sincronizar(48));
  } catch (e) { return fallo(e); }
}
