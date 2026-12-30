-- Broker · Celular del cliente (para mandarle el seguimiento por WhatsApp)
-- Pegá esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.
alter table public.ordenes add column if not exists telefono text;
