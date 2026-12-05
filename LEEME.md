# Broker · Pedidos y envíos (Next.js + Supabase)

Circuito: **Logística** carga el pedido y escanea el seguimiento → **Depósito** testea el color y escanea la etiqueta → **Andreani** retira y se escanea cada bulto → **Tablero** con todo el historial.

## Puesta en marcha (una sola vez)

### 1. Supabase (la base de datos)
1. Creá una cuenta gratis en https://supabase.com y un proyecto nuevo.
2. Entrá a **SQL Editor → New query**, pegá todo el contenido de `supabase/schema.sql` y tocá **Run**.
3. En **Authentication → Users → Add user**, creá un usuario por persona o por área (email + contraseña). Marcá *Auto Confirm User*.
4. En **Project Settings → API**, copiá la **Project URL** y la **anon public key**.

### 2. La app en tu computadora
Necesitás Node.js 18.17 o más nuevo (https://nodejs.org).
```bash
cd broker-next
cp .env.example .env.local      # en Windows: copy .env.example .env.local
# abrí .env.local y pegá la URL y la anon key
npm install
npm run dev
```
Abrí http://localhost:3000 y entrá con uno de los usuarios que creaste.

### 3. Publicarla en internet (Vercel, gratis)
1. Subí la carpeta a un repositorio de GitHub. El archivo `.env.local` no se sube.
2. En https://vercel.com tocá **Add New → Project**, elegí el repositorio.
3. En **Environment Variables** cargá `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Tocá **Deploy**. Te da un link para abrir desde cualquier compu o celular del galpón.

## Estructura
```
app/
  layout.tsx        fuentes y título
  page.tsx          entrada
  globals.css       todo el diseño (colores en :root)
components/
  App.tsx           login, cinta de áreas, navegación (#logistica #deposito #retiro #panel)
  Logistica.tsx     formulario del pedido + seguimiento con el lector
  Deposito.tsx      escaneo, testeo de color, elegir pedido
  Retiro.tsx        escaneo de bultos, planilla de retiro
  Tablero.tsx       todos los pedidos, buscador, copiar para Excel
  Detalle.tsx       ventana con el detalle y el historial de un pedido
  Login.tsx         ingreso
  ui.tsx            piezas comunes (tarjeta de pedido, resultado, ventana)
lib/
  store.tsx         conexión a Supabase, tiempo real, guardar/editar/borrar
  utils.ts          fechas, lector (norm), testeo (needTest), sonidos
  types.ts          tipos de datos
  supabase.ts       cliente de Supabase
supabase/schema.sql tabla, permisos y tiempo real
```

## Dónde tocar cada cosa
- **Vendedoras sugeridas**: `VENDEDORAS` en `components/Logistica.tsx`.
- **Qué renglones piden testeo de color**: `needTest` en `lib/utils.ts`.
- **Cómo se lee el código del lector**: `norm` en `lib/utils.ts`. Busca el número de 15 dígitos que empieza con 36 o 40.
- **Opciones de envío**: el `<select id="pEnv">` en `Logistica.tsx`.
- **Colores**: las variables de `:root` en `app/globals.css`.

## Notas
- Las pantallas se actualizan en vivo entre todas las compus por Supabase Realtime.
- Solo entran usuarios creados en Supabase. Cualquier usuario con cuenta puede cargar, editar y borrar pedidos.
- La app trae los pedidos de los últimos 120 días más los que todavía no salieron. Lo más viejo queda guardado en Supabase.
