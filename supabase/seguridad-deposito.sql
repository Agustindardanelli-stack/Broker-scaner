-- Broker · Seguridad del usuario de DEPÓSITO (ej. Marcos)
-- Pegá todo esto en Supabase → SQL Editor → New query → Run. Se puede correr más de una vez.
--
-- Qué hace:
--   * Los usuarios con rol "deposito" pueden VER todos los pedidos.
--   * Solo pueden ESCANEAR: cambiar seguimientos, estado y las horas de preparado/enviado.
--   * NO pueden crear pedidos, borrarlos ni cambiar cliente, productos, bultos, notas, etc.
--   * El resto de los usuarios sigue igual que antes.

-- ¿El usuario conectado es de depósito?
create or replace function public.es_deposito() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'rol', '') = 'deposito'
$$;

-- Permisos por acción
drop policy if exists "usuarios leen"      on public.ordenes;
drop policy if exists "usuarios escriben"  on public.ordenes;
drop policy if exists "usuarios crean"     on public.ordenes;
drop policy if exists "usuarios modifican" on public.ordenes;
drop policy if exists "usuarios borran"    on public.ordenes;

create policy "usuarios leen"      on public.ordenes for select to authenticated using (true);
create policy "usuarios crean"     on public.ordenes for insert to authenticated with check (not public.es_deposito());
create policy "usuarios modifican" on public.ordenes for update to authenticated using (true) with check (true);
create policy "usuarios borran"    on public.ordenes for delete to authenticated using (not public.es_deposito());

-- Al modificar: depósito solo puede tocar los datos del escaneo
create or replace function public.ordenes_control_deposito() returns trigger
language plpgsql as $$
declare
  permitidos text[] := array['segs','estado','preparado_at','preparado_por','despachado_at','despachado_por'];
begin
  if public.es_deposito()
     and (to_jsonb(new) - permitidos) is distinct from (to_jsonb(old) - permitidos) then
    raise exception 'El usuario de depósito solo puede escanear y marcar envíos.';
  end if;
  return new;
end $$;

drop trigger if exists ordenes_control_deposito on public.ordenes;
create trigger ordenes_control_deposito
  before update on public.ordenes
  for each row execute function public.ordenes_control_deposito();
