-- Broker · Excel Andreani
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
