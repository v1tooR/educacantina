-- Educa Cantina: instalação independente do portal de rematrícula.
-- Operações financeiras são atômicas; clientes não escrevem em carteiras/razão.
begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id),
  display_name text not null check (length(display_name) between 1 and 120),
  role text not null check (role in ('guardian', 'cashier', 'kitchen', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  registration text not null unique,
  class_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.guardian_students (
  profile_id uuid not null references public.profiles(id),
  student_id uuid not null references public.students(id),
  verified_by uuid not null references public.profiles(id),
  verified_at timestamptz not null default now(),
  primary key (profile_id, student_id)
);
create index guardian_students_student_idx on public.guardian_students(student_id);
create table public.wallets (
  student_id uuid primary key references public.students(id),
  balance_cents bigint not null default 0 check (balance_cents between 0 and 9007199254740991),
  daily_limit_cents integer check (daily_limit_cents >= 0),
  blocked boolean not null default false
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  description text not null default '',
  category text not null,
  price_cents integer not null check (price_cents between 1 and 1000000),
  stock_remaining integer check (stock_remaining >= 0),
  active boolean not null default true,
  image_path text,
  dietary_information text not null default ''
);
create table public.student_product_restrictions (
  student_id uuid not null references public.students(id),
  product_id uuid not null references public.products(id),
  primary key (student_id, product_id)
);
create index restrictions_product_idx on public.student_product_restrictions(product_id);
create table public.pickup_slots (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  label text not null,
  starts_at time not null,
  cutoff_at timestamptz not null,
  capacity integer not null check (capacity > 0),
  reserved_count integer not null default 0 check (reserved_count >= 0 and reserved_count <= capacity),
  active boolean not null default true,
  check (cutoff_at <= (service_date + starts_at) at time zone 'America/Sao_Paulo'),
  unique (service_date, starts_at)
);
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code bigint generated always as identity (start with 4801) unique,
  student_id uuid not null references public.students(id),
  created_by uuid not null references public.profiles(id),
  pickup_slot_id uuid references public.pickup_slots(id),
  service_date date not null,
  channel text not null check (channel in ('preorder', 'pos')),
  status text not null check (status in ('confirmed', 'preparing', 'ready', 'delivered', 'cancelled')),
  total_cents bigint not null check (total_cents > 0),
  idempotency_key uuid not null,
  request_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, idempotency_key),
  check ((channel = 'preorder' and pickup_slot_id is not null) or (channel = 'pos' and pickup_slot_id is null))
);
create index orders_student_date_idx on public.orders(student_id, service_date) where status <> 'cancelled';
create index orders_kitchen_idx on public.orders(service_date, status, created_at, id);
create index orders_actor_idx on public.orders(created_by);
create index orders_slot_idx on public.orders(pickup_slot_id);
create table public.order_items (
  order_id uuid not null references public.orders(id),
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity integer not null check (quantity between 1 and 20),
  unit_price_cents integer not null check (unit_price_cents > 0),
  primary key (order_id, product_id)
);
create index order_items_product_idx on public.order_items(product_id);
create table public.topups (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  requested_by uuid not null references public.profiles(id),
  provider_payment_id text not null unique,
  gross_cents bigint not null check (gross_cents between 1 and 10000000),
  net_cents bigint check (net_cents >= 0 and net_cents <= gross_cents),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'review_required')),
  created_at timestamptz not null default now(),
  credited_at timestamptz,
  check ((credited_at is null) or (net_cents is not null))
);
create index topups_student_idx on public.topups(student_id, created_at desc, id);
create index topups_requester_idx on public.topups(requested_by);
create table public.wallet_entries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  kind text not null check (kind in ('topup', 'purchase', 'reversal')),
  amount_cents bigint not null check (amount_cents <> 0),
  balance_after_cents bigint not null check (balance_after_cents >= 0),
  reference_id uuid not null,
  created_at timestamptz not null default now(),
  unique (kind, reference_id),
  check ((kind = 'purchase' and amount_cents < 0) or (kind <> 'purchase' and amount_cents > 0))
);
create index entries_student_cursor_idx on public.wallet_entries(student_id, created_at desc, id);
create table private.provider_events (
  event_id text primary key,
  event_type text not null,
  payment_id text,
  result text not null check (result in ('processed', 'ignored', 'review_required')),
  created_at timestamptz not null default now()
);
create table private.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table private.student_cards (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  token_hash text not null unique,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index student_cards_student_idx on private.student_cards(student_id);

create function private.is_staff(allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id = (select auth.uid()) and active and role = any(allowed_roles));
$$;
create function private.is_guardian_of(target_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.guardian_students gs join public.profiles p on p.id = gs.profile_id
    where gs.student_id = target_student and p.id = (select auth.uid()) and p.active and p.role = 'guardian');
$$;
create function private.can_read_student(target_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff(array['admin','cashier','kitchen']) or private.is_guardian_of(target_student);
$$;
create function private.has_profile()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id = (select auth.uid()) and active);
$$;

alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.guardian_students enable row level security;
alter table public.wallets enable row level security;
alter table public.products enable row level security;
alter table public.student_product_restrictions enable row level security;
alter table public.pickup_slots enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.topups enable row level security;
alter table public.wallet_entries enable row level security;
alter table private.provider_events enable row level security;
alter table private.audit_events enable row level security;
alter table private.student_cards enable row level security;

create policy profiles_read on public.profiles for select to authenticated
  using ((id = (select auth.uid()) and active) or private.is_staff(array['admin']));
create policy students_read on public.students for select to authenticated using (private.can_read_student(id));
create policy links_read on public.guardian_students for select to authenticated
  using ((profile_id = (select auth.uid()) and private.has_profile()) or private.is_staff(array['admin']));
create policy wallets_read on public.wallets for select to authenticated
  using (private.is_staff(array['admin','cashier']) or private.is_guardian_of(student_id));
create policy products_read on public.products for select to authenticated using (private.has_profile());
create policy products_admin on public.products for all to authenticated
  using (private.is_staff(array['admin'])) with check (private.is_staff(array['admin']));
create policy restrictions_read on public.student_product_restrictions for select to authenticated
  using (private.is_staff(array['admin','cashier']) or private.is_guardian_of(student_id));
create policy slots_read on public.pickup_slots for select to authenticated using (private.has_profile());
create policy orders_read on public.orders for select to authenticated using (private.can_read_student(student_id));
create policy items_read on public.order_items for select to authenticated
  using (exists(select 1 from public.orders o where o.id = order_id));
create policy topups_read on public.topups for select to authenticated
  using (private.is_staff(array['admin']) or private.is_guardian_of(student_id));
create policy entries_read on public.wallet_entries for select to authenticated
  using (private.is_staff(array['admin']) or private.is_guardian_of(student_id));

revoke all on public.profiles, public.students, public.guardian_students, public.wallets,
  public.products, public.student_product_restrictions, public.pickup_slots, public.orders,
  public.order_items, public.topups, public.wallet_entries from anon, authenticated;
grant select on public.profiles, public.students, public.guardian_students, public.wallets,
  public.products, public.student_product_restrictions, public.pickup_slots, public.orders,
  public.order_items, public.topups, public.wallet_entries to authenticated;
grant insert, update on public.products to authenticated;

create function private.reject_mutation() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Registro imutável.'; end;
$$;
create trigger entries_immutable before update or delete on public.wallet_entries
  for each row execute function private.reject_mutation();
create trigger audit_immutable before update or delete on private.audit_events
  for each row execute function private.reject_mutation();

create function private.checkout(p_student_id uuid, p_items jsonb, p_slot_id uuid, p_channel text, p_key uuid)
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
  if wallet.blocked or not exists(select 1 from public.students where id = p_student_id and active)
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
create function public.place_order(p_student_id uuid,p_items jsonb,p_slot_id uuid,p_channel text,p_key uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.checkout(p_student_id,p_items,p_slot_id,p_channel,p_key);
$$;

create function private.transition_order(p_order_id uuid,p_status text,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare current_order public.orders; wallet public.wallets; actor uuid := auth.uid(); allowed boolean := false;
begin
  if not private.is_staff(array['admin','kitchen','cashier']) then raise exception 'Acesso negado.'; end if;
  -- Mantém a mesma ordem de locks de checkout, inclusive em cancelamentos.
  select w.* into wallet from public.wallets w join public.orders o on o.student_id=w.student_id where o.id=p_order_id for update of w;
  select * into current_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pedido inexistente.'; end if;
  if current_order.status=p_status then return; end if;
  allowed := (current_order.status='confirmed' and p_status='preparing' or current_order.status='preparing' and p_status='ready')
    and private.is_staff(array['admin','kitchen']);
  allowed := allowed or (current_order.status='ready' and p_status='delivered' and private.is_staff(array['admin','cashier']));
  if p_status='cancelled' then
    -- Política provisória conservadora. Regras definitivas dependem de discovery.
    allowed := current_order.status='confirmed' and private.is_staff(array['admin']) and length(trim(coalesce(p_reason,''))) between 5 and 500;
  end if;
  if not allowed then raise exception 'Transição não autorizada.'; end if;
  if p_status='cancelled' then
    perform 1 from public.pickup_slots where id=current_order.pickup_slot_id for update;
    perform 1 from public.products where id in(select product_id from public.order_items where order_id=p_order_id) order by id for update;
    update public.wallets set balance_cents=balance_cents+current_order.total_cents where student_id=current_order.student_id;
    update public.products p set stock_remaining=p.stock_remaining+i.quantity from public.order_items i
      where i.order_id=p_order_id and p.id=i.product_id and p.stock_remaining is not null;
    update public.pickup_slots set reserved_count=reserved_count-1 where id=current_order.pickup_slot_id;
    insert into public.wallet_entries(student_id,kind,amount_cents,balance_after_cents,reference_id)
      values(current_order.student_id,'reversal',current_order.total_cents,wallet.balance_cents+current_order.total_cents,p_order_id);
  end if;
  update public.orders set status=p_status,updated_at=now() where id=p_order_id;
  insert into private.audit_events(actor_id,action,entity_id,detail)
    values(actor,'order.'||p_status,p_order_id,jsonb_build_object('reason',p_reason,'previous_status',current_order.status));
end;
$$;
create function public.set_order_status(p_order_id uuid,p_status text,p_reason text default null)
returns void language sql security invoker set search_path = '' as $$
  select private.transition_order(p_order_id,p_status,p_reason);
$$;

create function private.set_student_policy(p_student_id uuid,p_daily_limit_cents integer,p_blocked_products uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_guardian_of(p_student_id) and not private.is_staff(array['admin']) then raise exception 'Vínculo não autorizado.'; end if;
  if p_daily_limit_cents < 0 or p_blocked_products is null or cardinality(p_blocked_products)>200 then raise exception 'Política inválida.'; end if;
  perform 1 from public.wallets where student_id=p_student_id for update;
  if not found then raise exception 'Carteira inexistente.'; end if;
  update public.wallets set daily_limit_cents=p_daily_limit_cents where student_id=p_student_id;
  delete from public.student_product_restrictions where student_id=p_student_id;
  insert into public.student_product_restrictions(student_id,product_id) select p_student_id,unnest(p_blocked_products);
  insert into private.audit_events(actor_id,action,entity_id) values(auth.uid(),'student.policy_updated',p_student_id);
end;
$$;
create function public.set_student_policy(p_student_id uuid,p_daily_limit_cents integer,p_blocked_products uuid[])
returns void language sql security invoker set search_path = '' as $$
  select private.set_student_policy(p_student_id,p_daily_limit_cents,p_blocked_products);
$$;

create function private.credit_topup(p_event_id text,p_payment_id text,p_gross_cents bigint,p_net_cents bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare topup public.topups; wallet public.wallets; existing private.provider_events;
begin
  if length(coalesce(p_event_id,'')) not between 1 and 200 or p_net_cents is null or p_net_cents<0 or p_net_cents>p_gross_cents
    then raise exception 'Evento financeiro inválido.'; end if;
  select * into topup from public.topups where provider_payment_id=p_payment_id for update;
  if not found then raise exception 'Recarga não conciliada.'; end if;
  if p_gross_cents is distinct from topup.gross_cents then raise exception 'Valor divergente.'; end if;
  select * into existing from private.provider_events where event_id=p_event_id;
  if found then
    if existing.payment_id is distinct from p_payment_id or existing.event_type<>'PAYMENT_RECEIVED' then raise exception 'Identificador de evento conflitante.'; end if;
    return jsonb_build_object('duplicate',true,'credited',false);
  end if;
  if topup.status='review_required' or exists(select 1 from private.provider_events where payment_id=p_payment_id and result='review_required')
    then raise exception 'Recarga requer conferência.'; end if;
  if topup.credited_at is not null then
    insert into private.provider_events values(p_event_id,'PAYMENT_RECEIVED',p_payment_id,'processed',now());
    return jsonb_build_object('duplicate',true,'credited',false);
  end if;
  select * into wallet from public.wallets where student_id=topup.student_id for update;
  if not found then raise exception 'Carteira inexistente.'; end if;
  update public.wallets set balance_cents=balance_cents+topup.gross_cents where student_id=topup.student_id;
  update public.topups set status='confirmed',net_cents=p_net_cents,credited_at=now() where id=topup.id;
  insert into public.wallet_entries(student_id,kind,amount_cents,balance_after_cents,reference_id)
    values(topup.student_id,'topup',topup.gross_cents,wallet.balance_cents+topup.gross_cents,topup.id);
  insert into private.provider_events values(p_event_id,'PAYMENT_RECEIVED',p_payment_id,'processed',now());
  insert into private.audit_events(action,entity_id) values('topup.credited',topup.id);
  return jsonb_build_object('duplicate',false,'credited',true);
end;
$$;
create function public.process_payment_received(p_event_id text,p_payment_id text,p_gross_cents bigint,p_net_cents bigint)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.credit_topup(p_event_id,p_payment_id,p_gross_cents,p_net_cents);
$$;

create function private.review_payment_event(p_event_id text,p_event_type text,p_payment_id text,p_freeze boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare topup public.topups; existing private.provider_events;
begin
  if length(coalesce(p_event_id,'')) not between 1 and 200 or length(coalesce(p_event_type,'')) not between 1 and 120 then raise exception 'Evento inválido.'; end if;
  select * into topup from public.topups where provider_payment_id=p_payment_id for update;
  select * into existing from private.provider_events where event_id=p_event_id;
  if found then
    if existing.payment_id is distinct from p_payment_id or existing.event_type is distinct from p_event_type then raise exception 'Identificador de evento conflitante.'; end if;
    return;
  end if;
  insert into private.provider_events values(p_event_id,p_event_type,p_payment_id,case when p_freeze then 'review_required' else 'ignored' end,now());
  if p_freeze and topup.id is not null then
    update public.wallets set blocked=true where student_id=topup.student_id;
    update public.topups set status='review_required' where id=topup.id;
    insert into private.audit_events(action,entity_id) values('topup.review_required',topup.id);
  end if;
end;
$$;
create function public.record_payment_event(p_event_id text,p_event_type text,p_payment_id text,p_freeze boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.review_payment_event(p_event_id,p_event_type,p_payment_id,p_freeze);
$$;

create function private.resolve_student_card(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target_student uuid;
begin
  if not private.is_staff(array['admin','cashier']) then raise exception 'Acesso negado.'; end if;
  if length(coalesce(p_token,'')) not between 32 and 200 then raise exception 'Cartão inválido.'; end if;
  select c.student_id into target_student from private.student_cards c join public.students s on s.id=c.student_id
    where c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and c.revoked_at is null and s.active;
  if target_student is null then raise exception 'Cartão inválido.'; end if;
  return target_student;
end;
$$;
create function public.resolve_student_card(p_token text)
returns uuid language sql security invoker set search_path = '' as $$ select private.resolve_student_card(p_token); $$;

revoke all on all tables in schema private from public,anon,authenticated;
revoke all on all sequences in schema private from public,anon,authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_staff(text[]),private.is_guardian_of(uuid),private.can_read_student(uuid),private.has_profile() to authenticated;
grant execute on function private.checkout(uuid,jsonb,uuid,text,uuid),private.transition_order(uuid,text,text),private.set_student_policy(uuid,integer,uuid[]),private.resolve_student_card(text) to authenticated;
grant execute on function private.credit_topup(text,text,bigint,bigint),private.review_payment_event(text,text,text,boolean) to service_role;
revoke execute on function public.place_order(uuid,jsonb,uuid,text,uuid),public.set_order_status(uuid,text,text),public.set_student_policy(uuid,integer,uuid[]),public.resolve_student_card(text) from public,anon;
grant execute on function public.place_order(uuid,jsonb,uuid,text,uuid),public.set_order_status(uuid,text,text),public.set_student_policy(uuid,integer,uuid[]),public.resolve_student_card(text) to authenticated;
revoke execute on function public.process_payment_received(text,text,bigint,bigint),public.record_payment_event(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.process_payment_received(text,text,bigint,bigint),public.record_payment_event(text,text,text,boolean) to service_role;

-- O serviço usa RPCs. Nenhum grant genérico de escrita financeira.
-- Realtime só é ativado ao homologar o projeto Supabase; dados privados nunca entram na publicação.
commit;
