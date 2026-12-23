-- Broker · Tablero de Depósito: "Empezar a preparar" (quién lo está armando y desde qué hora)
-- Pegá todo esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.
-- Correlo DESPUÉS de seguridad-deposito.sql (reemplaza su control para sumar los campos nuevos).

alter table public.ordenes add column if not exists preparando_at  timestamptz;
alter table public.ordenes add column if not exists preparando_por text;

-- Depósito solo puede tocar los datos del escaneo y del tablero
create or replace function public.ordenes_control_deposito() returns trigger
language plpgsql as $$
declare
  permitidos text[] := array['segs','estado','preparando_at','preparando_por','preparado_at','preparado_por','despachado_at','despachado_por'];
begin
  if public.es_deposito()
     and (to_jsonb(new) - permitidos) is distinct from (to_jsonb(old) - permitidos) then
    raise exception 'El usuario de depósito solo puede escanear y mover pedidos en el tablero.';
  end if;
  return new;
end $$;
