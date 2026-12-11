-- Broker · Pedidos y envíos
-- Pegá todo esto en Supabase → SQL Editor → New query → Run

create extension if not exists pgcrypto;

create table if not exists public.ordenes (
  id              uuid primary key default gen_random_uuid(),
  fecha           date not null default current_date,
  vendedora       text not null default '',
  cliente         text not null,
  items           text[] not null default '{}',
  bultos          int  not null default 1 check (bultos between 1 and 99),
  envio           text not null default 'ANDREANI',
  notas           text not null default '',
  estado          text not null default 'pendiente'
                  check (estado in ('pendiente','preparado','despachado')),
  -- { "360003283656300": { "at": "...", "por": "...", "retiradoAt": "...", "retiradoPor": "..." } }
  segs            jsonb not null default '{}'::jsonb,
  -- { "0": { "ok": true, "at": "...", "por": "...", "nota": "" } }  (clave = renglón del pedido)
  tests           jsonb not null default '{}'::jsonb,
  creado_at       timestamptz not null default now(),
  creado_por      text,
  preparado_at    timestamptz,
  preparado_por   text,
  despachado_at   timestamptz,
  despachado_por  text,
  impreso_at      timestamptz,
  impreso_por     text,
  seg_pasado_at   timestamptz,
  seg_pasado_por  text,
  pagado_at       timestamptz,
  pagado_por      text,
  monto_envio     numeric(12,2)   -- lo que se cobra de envío
);

-- Si la tabla ya existía antes de agregar estas columnas:
alter table public.ordenes add column if not exists impreso_at     timestamptz;
alter table public.ordenes add column if not exists impreso_por    text;
alter table public.ordenes add column if not exists seg_pasado_at  timestamptz;
alter table public.ordenes add column if not exists seg_pasado_por text;
alter table public.ordenes add column if not exists pagado_at      timestamptz;
alter table public.ordenes add column if not exists pagado_por     text;
alter table public.ordenes add column if not exists monto_envio    numeric(12,2);

create index if not exists ordenes_fecha_idx  on public.ordenes (fecha desc);
create index if not exists ordenes_estado_idx on public.ordenes (estado);
create index if not exists ordenes_segs_idx   on public.ordenes using gin (segs);

-- Seguridad: solo usuarios con cuenta (creados por vos en Authentication → Users) leen y escriben
alter table public.ordenes enable row level security;

drop policy if exists "usuarios leen"     on public.ordenes;
drop policy if exists "usuarios escriben" on public.ordenes;
create policy "usuarios leen"     on public.ordenes for select to authenticated using (true);
create policy "usuarios escriben" on public.ordenes for all    to authenticated using (true) with check (true);
-- Después de esto, corré también supabase/seguridad-deposito.sql (limita al usuario de depósito).

-- Tiempo real: las otras áreas ven los cambios al instante
alter table public.ordenes replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.ordenes;
exception when duplicate_object then null; end $$;
