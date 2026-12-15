-- Broker · Conexión con Mercado Libre
-- Pegá todo esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.
-- Correlo DESPUÉS de schema.sql y seguridad-deposito.sql.

-- 1) Pedidos: datos de Mercado Libre y estado "cancelado"
alter table public.ordenes add column if not exists ml_clave           text;        -- 'ML-<pack o pedido>' (único)
alter table public.ordenes add column if not exists ml_ordenes         text[];      -- pedidos de ML que forman este pedido
alter table public.ordenes add column if not exists ml_envio_id        text;
alter table public.ordenes add column if not exists ml_limite_despacho timestamptz; -- hasta cuándo hay que despacharlo
alter table public.ordenes add column if not exists cancelado_at       timestamptz;

do $$ begin
  alter table public.ordenes add constraint ordenes_ml_clave_key unique (ml_clave);
exception when duplicate_object or duplicate_table then null; end $$;

alter table public.ordenes drop constraint if exists ordenes_estado_check;
alter table public.ordenes add constraint ordenes_estado_check
  check (estado in ('pendiente','preparado','despachado','cancelado'));

-- 2) Claves de la conexión. SIN políticas: solo el servidor (service role) las lee.
create table if not exists public.integraciones (
  proveedor      text primary key,
  datos          jsonb not null default '{}'::jsonb,
  actualizado_at timestamptz not null default now()
);
alter table public.integraciones enable row level security;

-- 3) Avisos que manda Mercado Libre. Uno por recurso: si llega repetido se vuelve a procesar, no se duplica.
create table if not exists public.ml_eventos (
  topic        text not null,
  recurso      text not null,                         -- '/orders/123'
  estado       text not null default 'pendiente'
               check (estado in ('pendiente','ok','ignorado','error','fallido')),
  intentos     int  not null default 0,
  ultimo_error text,
  detalle      text,
  recibido_at  timestamptz not null default now(),
  proximo_at   timestamptz not null default now(),    -- cuándo reintentar
  procesado_at timestamptz,
  primary key (topic, recurso)
);
create index if not exists ml_eventos_pend_idx on public.ml_eventos (proximo_at) where estado in ('pendiente','error');
alter table public.ml_eventos enable row level security;
