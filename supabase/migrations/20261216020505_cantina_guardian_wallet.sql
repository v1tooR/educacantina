alter table public.wallets
  add column guardian_blocked boolean not null default false,
  add column test_topups_enabled boolean not null default false;

create function private.set_wallet_guardian_block(p_student_id uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_guardian_of(p_student_id) then raise exception 'Vínculo não autorizado.'; end if;
  if p_blocked is null then raise exception 'Informe o estado de bloqueio.'; end if;

  update public.wallets set guardian_blocked = p_blocked
    where student_id = p_student_id and guardian_blocked is distinct from p_blocked;
  if found then
    insert into private.audit_events(actor_id,action,entity_id,detail)
      values (auth.uid(),'wallet.guardian_block_changed',p_student_id,jsonb_build_object('blocked',p_blocked));
  elsif not exists(select 1 from public.wallets where student_id = p_student_id) then
    raise exception 'Carteira não encontrada.';
  end if;
end;
$$;

create function private.add_wallet_test_credit(p_student_id uuid, p_amount_cents integer, p_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  payment_ref text := 'hml:' || actor::text || ':' || p_key::text;
  topup_id uuid;
  balance_after bigint;
begin
  if not private.is_guardian_of(p_student_id) then raise exception 'Vínculo não autorizado.'; end if;
  if p_key is null or p_amount_cents is null or p_amount_cents not between 1000 and 20000 then
    raise exception 'Informe um valor de teste entre 10 e 200 créditos.';
  end if;

  perform 1 from public.wallets w join public.students s on s.id=w.student_id
    where w.student_id=p_student_id and w.test_topups_enabled and s.active for update of w;
  if not found then raise exception 'Recarga de teste indisponível para este aluno.'; end if;

  insert into public.topups(student_id,requested_by,provider_payment_id,gross_cents,net_cents,status,credited_at)
    values (p_student_id,actor,payment_ref,p_amount_cents,p_amount_cents,'confirmed',now())
    on conflict (provider_payment_id) do nothing returning id into topup_id;
  if not found then
    if not exists(select 1 from public.topups where provider_payment_id=payment_ref
      and student_id=p_student_id and gross_cents=p_amount_cents) then
      raise exception 'Chave de recarga reutilizada com dados diferentes.';
    end if;
    return;
  end if;

  update public.wallets set balance_cents=balance_cents+p_amount_cents
    where student_id=p_student_id returning balance_cents into balance_after;
  insert into public.wallet_entries(student_id,kind,amount_cents,balance_after_cents,reference_id)
    values (p_student_id,'topup',p_amount_cents,balance_after,topup_id);
  insert into private.audit_events(actor_id,action,entity_id,detail)
    values (actor,'homologation.wallet_credited',topup_id,jsonb_build_object('student_id',p_student_id));
end;
$$;

create function public.set_wallet_guardian_block(p_student_id uuid, p_blocked boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.set_wallet_guardian_block(p_student_id, p_blocked);
$$;

create function public.add_wallet_test_credit(p_student_id uuid, p_amount_cents integer, p_key uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.add_wallet_test_credit(p_student_id, p_amount_cents, p_key);
$$;

revoke execute on function private.set_wallet_guardian_block(uuid,boolean),
  private.add_wallet_test_credit(uuid,integer,uuid), public.set_wallet_guardian_block(uuid,boolean),
  public.add_wallet_test_credit(uuid,integer,uuid) from public, anon;
grant execute on function private.set_wallet_guardian_block(uuid,boolean),
  private.add_wallet_test_credit(uuid,integer,uuid), public.set_wallet_guardian_block(uuid,boolean),
  public.add_wallet_test_credit(uuid,integer,uuid) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='wallets'
  ) then
    alter publication supabase_realtime add table public.wallets;
  end if;
end;
$$;

create or replace function private.checkout(p_student_id uuid, p_items jsonb, p_slot_id uuid, p_channel text, p_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); wallet public.wallets; slot public.pickup_slots;
  existing public.orders; product record; total bigint := 0; item_count integer := 0;
  order_id uuid; target_date date; request_hash text; role_name text;
begin
  select role into role_name from public.profiles where id = actor and active;
  if role_name is null or p_key is null then raise exception 'Acesso negado.'; end if;
  if p_channel = 'preorder' then
    if role_name <> 'guardian' or not private.is_guardian_of(p_student_id) then raise exception 'Vínculo não autorizado.'; end if;
  elsif p_channel = 'pos' then
    if role_name not in ('cashier','admin') or p_slot_id is not null then raise exception 'PDV não autorizado.'; end if;
  else raise exception 'Canal inválido.';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Itens inválidos.'; end if;
  if jsonb_array_length(p_items) not between 1 and 30 then raise exception 'Itens inválidos.'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) i where jsonb_typeof(i) <> 'object'
    or jsonb_typeof(i->'quantity') is distinct from 'number' or (i->>'quantity') !~ '^[0-9]{1,2}$'
    or (i->>'quantity')::int not between 1 and 20 or i->>'product_id' is null) then
    raise exception 'Quantidade inválida.';
  end if;
  if (select count(distinct i->>'product_id') from jsonb_array_elements(p_items) i) <> jsonb_array_length(p_items)
    then raise exception 'Produto duplicado.'; end if;
  select md5(jsonb_build_object('student',p_student_id,'slot',p_slot_id,'channel',p_channel,'items',
    (select jsonb_agg(jsonb_build_object('product_id',i->>'product_id','quantity',(i->>'quantity')::int) order by i->>'product_id')
      from jsonb_array_elements(p_items) i))::text) into request_hash;
  -- Ordem de locks: carteira -> intervalo -> produtos ordenados. Sem chamadas HTTP nesta transação.
  select * into wallet from public.wallets where student_id = p_student_id for update;
  if not found then raise exception 'Carteira não encontrada.'; end if;
  select * into existing from public.orders where created_by = actor and idempotency_key = p_key;
  if found then
    if existing.request_hash <> request_hash then raise exception 'Chave de confirmação reutilizada com dados diferentes.'; end if;
    return existing.id;
  end if;
  if wallet.blocked or wallet.guardian_blocked or not exists(select 1 from public.students where id = p_student_id and active)
    then raise exception 'Aluno ou carteira bloqueados.'; end if;
  if p_channel = 'preorder' then
    select * into slot from public.pickup_slots where id = p_slot_id for update;
    if not found or not slot.active or slot.cutoff_at <= clock_timestamp()
      or slot.service_date < (clock_timestamp() at time zone 'America/Sao_Paulo')::date
      or slot.reserved_count >= slot.capacity then raise exception 'Intervalo indisponível.'; end if;
    target_date := slot.service_date;
  else target_date := (clock_timestamp() at time zone 'America/Sao_Paulo')::date;
  end if;
  for product in
    select p.*, i.quantity from public.products p
    join jsonb_to_recordset(p_items) as i(product_id uuid, quantity integer) on i.product_id = p.id
    order by p.id for update of p
  loop
    item_count := item_count + 1;
    if not product.active or (product.stock_remaining is not null and product.stock_remaining < product.quantity)
      then raise exception 'Produto indisponível ou sem estoque.'; end if;
    if exists(select 1 from public.student_product_restrictions where student_id = p_student_id and product_id = product.id)
      then raise exception 'Produto bloqueado pela família.'; end if;
    total := total + product.price_cents::bigint * product.quantity;
  end loop;
  if item_count <> jsonb_array_length(p_items) then raise exception 'Produto inexistente.'; end if;
  if wallet.balance_cents < total then raise exception 'Saldo insuficiente.'; end if;
  if wallet.daily_limit_cents is not null and wallet.daily_limit_cents < total + coalesce(
    (select sum(total_cents) from public.orders where student_id = p_student_id and service_date = target_date and status <> 'cancelled'),0)
    then raise exception 'Limite diário excedido.'; end if;
  insert into public.orders(student_id,created_by,pickup_slot_id,service_date,channel,status,total_cents,idempotency_key,request_hash)
    values(p_student_id,actor,p_slot_id,target_date,p_channel,case when p_channel='pos' then 'delivered' else 'confirmed' end,total,p_key,request_hash)
    returning id into order_id;
  insert into public.order_items(order_id,product_id,product_name,quantity,unit_price_cents)
    select order_id,p.id,p.name,i.quantity,p.price_cents from public.products p
    join jsonb_to_recordset(p_items) as i(product_id uuid,quantity integer) on p.id=i.product_id;
  update public.products p set stock_remaining = p.stock_remaining - i.quantity
    from jsonb_to_recordset(p_items) as i(product_id uuid,quantity integer) where p.id=i.product_id and p.stock_remaining is not null;
  update public.wallets set balance_cents = balance_cents - total where student_id = p_student_id;
  if p_channel='preorder' then update public.pickup_slots set reserved_count=reserved_count+1 where id=p_slot_id; end if;
  insert into public.wallet_entries(student_id,kind,amount_cents,balance_after_cents,reference_id)
    values(p_student_id,'purchase',-total,wallet.balance_cents-total,order_id);
  insert into private.audit_events(actor_id,action,entity_id) values(actor,'order.created',order_id);
  return order_id;
end;
$$;
