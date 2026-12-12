// Abre la pantalla de Tiendanube para autorizar la app (una sola vez)
export async function GET() {
  const app = process.env.TN_APP_ID;
  if (!app) return new Response('Falta TN_APP_ID en las variables de entorno de Vercel.', { status: 500 });
  return Response.redirect(`https://www.tiendanube.com/apps/${encodeURIComponent(app)}/authorize`, 302);
}
