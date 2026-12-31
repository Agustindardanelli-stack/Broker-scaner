# Broker · Pedidos y envíos

App interna de Broker (pinturas y revestimientos): Logística carga los pedidos → Depósito los prepara y escanea las etiquetas → Andreani (u otro transporte) retira.
Producción: https://brokerpedidos.vercel.app (Vercel, se publica solo con cada push a `main`).

## Cómo trabajar con el dueño
- Habla en castellano rioplatense y no es programador: respuestas cortas, sin jerga, con pasos concretos.
- Todo texto de la app va en castellano rioplatense ("tocá", "escaneá").
- Push a `main` = publicar en producción. Commitear está bien; **preguntar antes de cada push**.
- Nunca pedir ni commitear claves (service role, Client Secret de ML, clave de Google): van solo en Vercel → Environment Variables.
- Antes de commitear: `npx tsc --noEmit` y `npm run build`.
- En Windows, no editar archivos con PowerShell `Set-Content`/`Get-Content` (rompe los acentos). Después de cualquier edición por script, buscar `Ã` en el archivo.

## Stack
- Next.js 15 (App Router) + React 19, sin librería de UI: estilos en `app/globals.css`.
- Supabase (Postgres + auth + realtime). Cliente en `lib/supabase.ts`; estado global y realtime en `lib/store.tsx` (carga 120 días de pedidos).
- Rutas de servidor en `app/api/*`. `lib/servidor.ts` (service role) es solo para servidor (`server-only`).
- Fuentes locales con `@fontsource` (no usar `next/font/google`: hizo fallar el build en Vercel).

## Partes
- `components/App.tsx`: pestañas (Logística, Depósito, Andreani, Tania y Magali, Tablero). `Retiro.tsx` es el escáner de retiro.
- `components/Logistica.tsx`: alta/edición de pedidos, impresión de papelitos, seguimiento pasado / pagado, botón WhatsApp (`lib/whatsapp.ts`), aviso de pedido repetido.
- `components/Deposito.tsx`: escaneo de etiquetas, tablero de 2 columnas (rojo por preparar / verde enviados hoy) en filas compactas, pestaña "Qué sacar" (`QueSacar.tsx`), aviso de pedido nuevo con sirena + voz (`lib/voz.ts`, `/api/voz` con Google TTS; si falta `GOOGLE_TTS_KEY` usa la voz de la compu). Retiro a las 17:00.
- `components/Vendedoras.tsx`: envíos de Tania y Magali, comisión por semana (lunes a domingo).
- `components/Estadisticas.tsx`: gráficos del Tablero.
- Mercado Libre: `lib/mercadolibre.ts` + `app/api/mercadolibre/*` (OAuth, webhook, cron diario en `vercel.json`).
- Usuarios de depósito: `app_metadata.rol = 'deposito'`; un trigger en la base limita qué columnas pueden cambiar (`supabase/deposito-tablero.sql`).

## Base de datos
Los cambios de esquema van como archivos en `supabase/*.sql`, que el dueño pega en Supabase → SQL Editor (tienen que poder correrse más de una vez: `if not exists`). Si una columna nueva todavía puede no existir, el código no tiene que romperse sin ella.

## Variables de entorno
Ver `.env.example`.
