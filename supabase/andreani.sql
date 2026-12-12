-- Broker · Excel Andreani + conexión con Tiendanube / Mercado Libre
-- Pegá todo esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.

-- Pedidos ya exportados al Excel de Andreani (para no duplicarlos)
create table if not exists public.andreani_exportados (
  clave         text primary key,            -- 'TN-1234' / 'ML-2000000001'
  origen        text not null,
  cliente       text,
  dni           text,
  exportado_at  timestamptz not null default now(),
  exportado_por text
);
create index if not exists andreani_exportados_dni_idx on public.andreani_exportados (dni);

alter table public.andreani_exportados enable row level security;
drop policy if exists "logistica exportados" on public.andreani_exportados;
create policy "logistica exportados" on public.andreani_exportados for all to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'rol', '') <> 'deposito')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'rol', '') <> 'deposito');

-- Claves de Tiendanube / Mercado Libre. SIN políticas: solo el servidor (service role) las lee.
create table if not exists public.integraciones (
  proveedor      text primary key,           -- 'tiendanube' / 'mercadolibre'
  datos          jsonb not null default '{}'::jsonb,
  actualizado_at timestamptz not null default now()
);
alter table public.integraciones enable row level security;
