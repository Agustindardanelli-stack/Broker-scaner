/**
 * Voz de Google (Cloud Text-to-Speech) para los avisos del depósito.
 * POST { texto } → audio MP3. La clave GOOGLE_TTS_KEY queda en el servidor, nunca llega al navegador.
 * Solo responde a usuarios logueados, para que nadie gaste la cuenta de Google desde afuera.
 */
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const supa = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://sin-configurar.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sin-configurar',
  { auth: { persistSession: false } },
);

export async function GET() {
  return Response.json({ configurado: Boolean(process.env.GOOGLE_TTS_KEY) });
}

export async function POST(req: Request) {
  const clave = process.env.GOOGLE_TTS_KEY;
  if (!clave) return Response.json({ error: 'Falta GOOGLE_TTS_KEY en las variables de entorno' }, { status: 503 });

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ error: 'Tenés que iniciar sesión' }, { status: 401 });
  const { data: u, error: eu } = await supa.auth.getUser(token);
  if (eu || !u.user) return Response.json({ error: 'Sesión vencida: volvé a entrar' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const texto = String(body?.texto || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!texto) return Response.json({ error: 'Falta el texto' }, { status: 400 });

  const voz = process.env.GOOGLE_TTS_VOZ || 'es-US-Neural2-A';
  try {
    const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': clave },
      body: JSON.stringify({
        input: { text: texto },
        voice: { languageCode: voz.split('-').slice(0, 2).join('-'), name: voz },
        // volumeGainDb: lo más alto que Google deja sin que se rompa (máximo 16)
        audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0, volumeGainDb: 10, effectsProfileId: ['large-home-entertainment-class-device'] },
      }),
      cache: 'no-store',
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.audioContent) {
      return Response.json({ error: `Google: ${j?.error?.message || r.status}` }, { status: 502 });
    }
    return new Response(Buffer.from(j.audioContent, 'base64'), {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
