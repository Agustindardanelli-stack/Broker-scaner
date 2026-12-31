-- Broker · Ajustes que se cambian desde la app (por ahora: la meta semanal de ventas de cada vendedora)
-- Pegá todo esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.
-- Correlo DESPUÉS de seguridad-deposito.sql (usa la función es_deposito).

create table if not exists public.ajustes (
  clave           text primary key,
  valor           jsonb not null default '{}'::jsonb,
  actualizado_at  timestamptz not null default now(),
  actualizado_por text
);
alter table public.ajustes enable row level security;

-- Todos los usuarios logueados los leen; los cambia cualquiera menos depósito
drop policy if exists "ajustes leen"      on public.ajustes;
drop policy if exists "ajustes crean"     on public.ajustes;
drop policy if exists "ajustes modifican" on public.ajustes;
create policy "ajustes leen"      on public.ajustes for select to authenticated using (true);
create policy "ajustes crean"     on public.ajustes for insert to authenticated with check (not public.es_deposito());
create policy "ajustes modifican" on public.ajustes for update to authenticated using (not public.es_deposito()) with check (not public.es_deposito());

-- Meta inicial: $ 12.000.000 por semana cada una
insert into public.ajustes (clave, valor)
values ('metas', '{"TANIA": 12000000, "MAGALI": 12000000}')
on conflict (clave) do nothing;
