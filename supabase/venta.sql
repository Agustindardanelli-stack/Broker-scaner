-- Broker · Monto de la venta (para las vendedoras: Tania y Magali)
-- Pegá esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.
alter table public.ordenes add column if not exists monto_venta numeric;
