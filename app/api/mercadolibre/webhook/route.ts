import { after } from 'next/server';
import { type Aviso, procesarPendientes, registrarAviso } from '@/lib/mercadolibre';

export const dynamic = 'force-dynamic';

// Avisos de Mercado Libre. Hay que responder 200 rápido: se guarda el aviso y se procesa después de responder.
// No se confía en el contenido: al procesar se vuelve a consultar el pedido en la API.
// Abrirla en el navegador (o que Mercado Libre la pruebe al guardar la app) responde que está activa
export async function GET() {
  return Response.json({ ok: true, mensaje: 'Webhook de Mercado Libre activo. Mercado Libre manda los avisos por POST.' });
}

export async function POST(req: Request) {
  const aviso = (await req.json().catch(() => null)) as Aviso | null;
  if (!aviso) return new Response(null, { status: 200 });
  try {
    const ev = await registrarAviso(aviso);
    if (ev) after(() => procesarPendientes(10).catch((e) => console.error('ML: error procesando avisos', e)));
    return new Response(null, { status: 200 });
  } catch (e) {
    // Si no se pudo guardar, se responde error para que Mercado Libre lo vuelva a mandar
    console.error('ML: no se pudo guardar el aviso', e);
    return new Response(null, { status: 500 });
  }
}
