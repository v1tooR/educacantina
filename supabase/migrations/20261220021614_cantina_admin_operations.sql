-- The school registry is imported from the enrollment project. Only verified matches can provision access.
create table private.school_actors (
  source_id uuid primary key,
  name text not null,
  email text,
  role text not null check (role in ('admin','guardian')),
  verified boolean not null default false,
  profile_id uuid unique references public.profiles(id),
  provisioning_error text
);
create unique index school_actors_verified_email on private.school_actors(lower(email)) where verified;
create table private.school_links (
  source_id uuid not null references private.school_actors(source_id),
  student_id uuid not null references public.students(id),
  primary key(source_id,student_id)
);
create index school_links_student_idx on private.school_links(student_id);
create table private.school_payers (
  source_id uuid not null references private.school_actors(source_id),
  environment text not null check(environment in ('sandbox','production')),
  customer_id text not null,
  primary key(source_id,environment)
);
create table private.operations_settings (
  id boolean primary key default true check(id),
  sales_enabled boolean not null default true,
  recharges_enabled boolean not null default true
);
insert into private.operations_settings default values;

alter table private.school_actors enable row level security;
alter table private.school_links enable row level security;
alter table private.school_payers enable row level security;
alter table private.operations_settings enable row level security;
revoke all on private.school_actors,private.school_links,private.school_payers,private.operations_settings from public,anon,authenticated;

-- Pausing new purchases or charges still permits idempotent retries and reception of payments already emitted.
create function private.require_operation_open() returns trigger language plpgsql security definer set search_path='' as $$
declare config private.operations_settings;
begin
  select * into strict config from private.operations_settings where id for share;
  if tg_table_name='orders' and not config.sales_enabled then raise exception 'Vendas temporariamente suspensas.'; end if;
  if tg_table_name='pix_topup_intents' and not config.recharges_enabled then raise exception 'Recargas temporariamente suspensas.'; end if;
  if tg_table_name='topups' then
    if not config.recharges_enabled and new.provider_payment_id like 'hml:%' then raise exception 'Recargas temporariamente suspensas.'; end if;
  end if;
  return new;
end;
$$;
create trigger orders_operation_gate before insert on public.orders for each row execute function private.require_operation_open();
create trigger pix_operation_gate before insert on private.pix_topup_intents for each row execute function private.require_operation_open();
create trigger test_credit_operation_gate before insert on public.topups for each row execute function private.require_operation_open();
revoke execute on function private.require_operation_open() from public,anon,authenticated;

-- Administrative writes use an audited RPC rather than broad table writes.
revoke insert, update on public.products from authenticated;
create function private.admin_cantina(p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  entity uuid;
  target uuid;
  selected uuid;
  card_token text;
  current_product public.products;
  results jsonb := '[]'::jsonb;
  start_date date := coalesce((p_input->>'from')::date,(now() at time zone 'America/Sao_Paulo')::date);
  end_date date := coalesce((p_input->>'to')::date,start_date);
  day_today date := (now() at time zone 'America/Sao_Paulo')::date;
  reason text := trim(coalesce(p_input->>'reason',''));
  amount bigint;
  previous_slot public.pickup_slots;
begin
  if not private.is_staff(array['admin']) then raise exception 'Acesso administrativo obrigatório.'; end if;
  if end_date < start_date or end_date > start_date + 366 then raise exception 'Período inválido.'; end if;

  case p_action
    when 'overview' then
      return jsonb_build_object(
        'students',(select count(*) from public.students where active),
        'cards',(select count(distinct student_id) from private.student_cards where revoked_at is null),
        'staff',(select count(*) from public.profiles where active and role<>'guardian'),
        'families_pending',(select count(*) from private.school_actors where role='guardian' and profile_id is null),
        'stock_low',(select count(*) from public.products where active and stock_remaining <= 5),
        'orders',(select count(*) from public.orders o join public.wallets w on w.student_id=o.student_id where service_date=day_today and status <> 'cancelled' and not w.test_topups_enabled),
        'sales_cents',(select coalesce(sum(total_cents),0) from public.orders o join public.wallets w on w.student_id=o.student_id where service_date=day_today and status <> 'cancelled' and not w.test_topups_enabled),
        'settings',(select to_jsonb(o)-'id' from private.operations_settings o where id));
    when 'registry' then
      return (select coalesce(jsonb_agg(jsonb_build_object('source_id',a.source_id,'name',a.name,'email',a.email,'verified',a.verified,'profile_id',a.profile_id,'error',a.provisioning_error,'students',
        (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'registration',s.registration) order by s.name),'[]') from private.school_links l join public.students s on s.id=l.student_id where l.source_id=a.source_id)) order by a.name),'[]')
        from private.school_actors a where a.role='guardian' and (coalesce(p_input->>'search','')='' or a.name ilike '%' || (p_input->>'search') || '%' or a.email ilike '%' || (p_input->>'search') || '%'));
    when 'staff' then
      return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'email',u.email,'role',p.role,'active',p.active) order by p.role,p.display_name),'[]') from public.profiles p join auth.users u on u.id=p.id where p.role<>'guardian');
    when 'guardians' then
      return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'email',u.email,'role',p.role,'active',p.active,'students',
        (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'registration',s.registration) order by s.name),'[]') from public.guardian_students l join public.students s on s.id=l.student_id where l.profile_id=p.id)) order by p.display_name),'[]') from public.profiles p join auth.users u on u.id=p.id where p.role='guardian');
    when 'students' then
      return (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('wallet',to_jsonb(w),'card_active',exists(select 1 from private.student_cards c where c.student_id=s.id and c.revoked_at is null)) order by s.name),'[]')
        from public.students s left join public.wallets w on w.student_id=s.id);
    when 'save_student' then
      entity := coalesce((p_input->>'id')::uuid,gen_random_uuid());
      if length(trim(coalesce(p_input->>'registration','')))=0 or length(trim(coalesce(p_input->>'class_name','')))=0 then raise exception 'Informe a matrícula e a turma.'; end if;
      insert into public.students(id,name,registration,class_name,active) values(entity,trim(p_input->>'name'),trim(p_input->>'registration'),trim(p_input->>'class_name'),coalesce((p_input->>'active')::boolean,true))
      on conflict(id) do update set name=excluded.name,registration=excluded.registration,class_name=excluded.class_name,active=excluded.active;
      insert into public.wallets(student_id,balance_cents) values(entity,0) on conflict(student_id) do nothing;
    when 'save_product' then
      entity := coalesce((p_input->>'id')::uuid,gen_random_uuid());
      select * into current_product from public.products where id=entity for update;
      amount := coalesce((p_input->>'stock_delta')::integer,0);
      if length(trim(coalesce(p_input->>'category','')))=0 then raise exception 'Informe a categoria.'; end if;
      if p_input->>'image_path' is not null and p_input->>'image_path' !~ '^/menu/[a-zA-Z0-9_.-]+$' and p_input->>'image_path'<>'' then raise exception 'Caminho de imagem inválido.'; end if;
      if current_product.id is not null and amount<>0 and length(reason)<5 then raise exception 'Informe o motivo do ajuste de estoque.'; end if;
      if current_product.id is null then
        insert into public.products(id,name,category,description,price_cents,stock_remaining,active,image_path,dietary_information)
          values(entity,trim(p_input->>'name'),trim(p_input->>'category'),coalesce(p_input->>'description',''),(p_input->>'price_cents')::integer,amount,coalesce((p_input->>'active')::boolean,true),nullif(p_input->>'image_path',''),coalesce(p_input->>'dietary_information',''));
      else
        update public.products set name=trim(p_input->>'name'),category=trim(p_input->>'category'),description=coalesce(p_input->>'description',''),price_cents=(p_input->>'price_cents')::integer,
          stock_remaining=case when stock_remaining is null and amount=0 then null else coalesce(stock_remaining,0)+amount end,
          active=coalesce((p_input->>'active')::boolean,true),image_path=nullif(p_input->>'image_path',''),dietary_information=coalesce(p_input->>'dietary_information','') where id=entity;
      end if;
    when 'save_slot' then
      entity := coalesce((p_input->>'id')::uuid,gen_random_uuid());
      select * into previous_slot from public.pickup_slots where id=entity for update;
      if previous_slot.reserved_count>0 and (previous_slot.service_date<>(p_input->>'service_date')::date or previous_slot.starts_at<>(p_input->>'starts_at')::time) then raise exception 'Horário com reservas não pode mudar de data ou hora.'; end if;
      insert into public.pickup_slots(id,service_date,label,starts_at,cutoff_at,capacity,active)
        values(entity,(p_input->>'service_date')::date,trim(p_input->>'label'),(p_input->>'starts_at')::time,((p_input->>'service_date')::date+(p_input->>'cutoff_time')::time) at time zone 'America/Sao_Paulo',(p_input->>'capacity')::integer,coalesce((p_input->>'active')::boolean,true))
      on conflict(id) do update set service_date=excluded.service_date,label=excluded.label,starts_at=excluded.starts_at,cutoff_at=excluded.cutoff_at,capacity=excluded.capacity,active=excluded.active;
    when 'issue_cards' then
      if jsonb_typeof(p_input->'students') is distinct from 'array' or jsonb_array_length(p_input->'students') not between 1 and 50 then raise exception 'Selecione de 1 a 50 alunos.'; end if;
      for selected in select distinct value::uuid from jsonb_array_elements_text(p_input->'students') order by value::uuid loop
        perform 1 from public.students where id=selected and active for update;
        if not found then raise exception 'Aluno indisponível.'; end if;
        if exists(select 1 from private.student_cards where student_id=selected and revoked_at is null) and not coalesce((p_input->>'replace')::boolean,false) then continue; end if;
        update private.student_cards set revoked_at=now() where student_id=selected and revoked_at is null;
        card_token := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
        insert into private.student_cards(student_id,token_hash) values(selected,encode(sha256(convert_to(card_token,'UTF8')),'hex')) returning id into entity;
        insert into private.audit_events(actor_id,action,entity_id,detail) values(actor,'card.issued',entity,jsonb_build_object('student_id',selected));
        results := results || (select jsonb_build_array(jsonb_build_object('student_id',id,'name',name,'registration',registration,'class_name',class_name,'token',card_token)) from public.students where id=selected);
      end loop;
      return results;
    when 'revoke_card' then
      entity := (p_input->>'student_id')::uuid;
      perform 1 from public.students where id=entity for update;
      update private.student_cards set revoked_at=now() where student_id=entity and revoked_at is null;
    when 'staff_active' then
      entity := (p_input->>'id')::uuid;
      if entity=actor then raise exception 'O próprio acesso não pode ser desativado.'; end if;
      update public.profiles set active=(p_input->>'active')::boolean where id=entity and role<>'guardian';
      if not found then raise exception 'Perfil da equipe não encontrado.'; end if;
    when 'guardian_active' then
      entity := (p_input->>'id')::uuid;
      if length(reason)<5 then raise exception 'Informe o motivo da alteração.'; end if;
      update public.profiles set active=(p_input->>'active')::boolean where id=entity and role='guardian';
      if not found then raise exception 'Responsável não encontrado.'; end if;
    when 'settings' then
      if length(reason)<5 then raise exception 'Informe o motivo da alteração.'; end if;
      update private.operations_settings set sales_enabled=coalesce((p_input->>'sales_enabled')::boolean,sales_enabled),recharges_enabled=coalesce((p_input->>'recharges_enabled')::boolean,recharges_enabled) where id;
    when 'link_guardian' then
      entity := (p_input->>'student_id')::uuid;
      target := (p_input->>'profile_id')::uuid;
      if not exists(select 1 from public.profiles where id=target and role='guardian' and active) then raise exception 'Responsável não encontrado.'; end if;
      insert into public.guardian_students(profile_id,student_id,verified_by) values(target,entity,actor) on conflict do nothing;
    when 'unlink_guardian' then
      entity := (p_input->>'student_id')::uuid;
      target := (p_input->>'profile_id')::uuid;
      if length(reason)<5 then raise exception 'Informe o motivo da remoção do vínculo.'; end if;
      delete from public.guardian_students where student_id=entity and profile_id=target;
    when 'finance' then
      return jsonb_build_object(
        'sales',(select jsonb_build_object('amount_cents',coalesce(sum(total_cents),0),'orders',count(*)) from public.orders o where o.service_date between start_date and end_date and o.status<>'cancelled' and not exists(select 1 from public.wallets w where w.student_id=o.student_id and w.test_topups_enabled)),
        'topups',(select jsonb_build_object('gross_cents',coalesce(sum(t.gross_cents) filter(where t.status='confirmed'),0),'net_cents',coalesce(sum(t.net_cents) filter(where t.status='confirmed'),0),'fee_cents',round(coalesce(sum(t.net_cents) filter(where t.status='confirmed'),0)*0.015),'pending',count(*) filter(where t.status='pending'),'review_required',count(*) filter(where t.status='review_required')) from public.topups t join private.pix_topup_intents i on i.topup_id=t.id and i.environment='production' where ((coalesce(t.credited_at,t.created_at) at time zone 'America/Sao_Paulo')::date between start_date and end_date)),
        'review',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'student_id',t.student_id,'student',s.name,'payment_id',t.provider_payment_id,'gross_cents',t.gross_cents,'status',t.status,'created_at',t.created_at) order by t.created_at desc),'[]') from public.topups t join public.students s on s.id=t.student_id where t.status='review_required'),
        'orders',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'student',s.name,'service_date',o.service_date,'channel',o.channel,'total_cents',o.total_cents,'status',o.status) order by o.created_at desc),'[]') from (select o.* from public.orders o join public.wallets w on w.student_id=o.student_id where service_date between start_date and end_date and not w.test_topups_enabled order by o.created_at desc limit 1000) o join public.students s on s.id=o.student_id),
        'receipts',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'student',s.name,'payment_id',t.provider_payment_id,'gross_cents',t.gross_cents,'net_cents',t.net_cents,'status',t.status,'created_at',t.created_at,'credited_at',t.credited_at) order by t.created_at desc),'[]') from (select t.* from public.topups t join private.pix_topup_intents i on i.topup_id=t.id where i.environment='production' and (coalesce(t.credited_at,t.created_at) at time zone 'America/Sao_Paulo')::date between start_date and end_date order by t.created_at desc limit 1000) t join public.students s on s.id=t.student_id));
    when 'review_note' then
      entity := (p_input->>'topup_id')::uuid;
      if length(reason)<5 or not exists(select 1 from public.topups where id=entity and status='review_required') then raise exception 'Informe o motivo da conferência.'; end if;
    else raise exception 'Operação administrativa inválida.';
  end case;
  insert into private.audit_events(actor_id,action,entity_id,detail) values(actor,'admin.'||p_action,entity,jsonb_build_object('reason',reason));
  return jsonb_build_object('id',entity);
end;
$$;
create function public.admin_cantina(p_action text,p_input jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select private.admin_cantina(p_action,p_input); $$;
revoke execute on function private.admin_cantina(text,jsonb),public.admin_cantina(text,jsonb) from public,anon;
grant execute on function private.admin_cantina(text,jsonb),public.admin_cantina(text,jsonb) to authenticated;

-- Service role operations for Auth Admin. The caller verifies an administrator's session before using manage_user.
create function private.cantina_service_access(p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  src private.school_actors;
  uid uuid;
  actor uuid;
  profile_role text;
  profile_name text;
  existing public.profiles;
  user_email text;
  user_confirmed boolean;
begin
  if p_action='queue' then
    return (select coalesce(jsonb_agg(jsonb_build_object('source_id',source_id,'name',name,'email',email,'role',role) order by (role='admin') desc,source_id),'[]') from
      (select * from private.school_actors where verified and profile_id is null and provisioning_error is null order by (role='admin') desc,source_id limit 16) a);
  end if;
  if p_action='authorize_admin' then
    return to_jsonb(exists(select 1 from public.profiles where id=(p_input->>'actor')::uuid and role='admin' and active));
  end if;
  if p_action='source_error' then
    update private.school_actors set provisioning_error=left(p_input->>'code',120) where source_id=(p_input->>'source_id')::uuid and profile_id is null;
    return 'true'::jsonb;
  end if;
  uid := (p_input->>'user_id')::uuid;
  select lower(email),email_confirmed_at is not null into user_email,user_confirmed from auth.users where id=uid;
  if not found then raise exception 'Usuário Auth não encontrado.'; end if;
  if p_action='attach_source' then
    select * into strict src from private.school_actors where source_id=(p_input->>'source_id')::uuid for update;
    if not src.verified or user_email is distinct from lower(src.email) or not user_confirmed or (src.profile_id is not null and src.profile_id<>uid) then raise exception 'Identidade escolar não confirmada.'; end if;
    profile_role:=src.role; profile_name:=src.name; actor:=null;
  elsif p_action='manage_user' then
    actor := (p_input->>'actor')::uuid;
    if not exists(select 1 from public.profiles where id=actor and role='admin' and active) then raise exception 'Acesso administrativo obrigatório.'; end if;
    profile_role:=p_input->>'role'; profile_name:=trim(p_input->>'name');
    if profile_role not in ('guardian','cashier','kitchen','admin') or user_email is distinct from lower(p_input->>'email') then raise exception 'Perfil inválido.'; end if;
    if profile_role='guardian' and p_input->>'source_id' is not null then
      select * into strict src from private.school_actors where source_id=(p_input->>'source_id')::uuid for update;
      if src.role<>'guardian' or (src.profile_id is not null and src.profile_id<>uid) or (src.verified and lower(src.email) is distinct from user_email) then raise exception 'Cadastro escolar incompatível.'; end if;
    end if;
  else raise exception 'Operação inválida.';
  end if;
  select * into existing from public.profiles where id=uid;
  if found and existing.role<>profile_role then raise exception 'E-mail já utilizado com outro perfil.'; end if;
  insert into public.profiles(id,display_name,role,active) values(uid,profile_name,profile_role,true) on conflict(id) do nothing;
  if p_action='attach_source' then
    update private.school_actors set profile_id=uid,provisioning_error=null where source_id=src.source_id;
    if profile_role='guardian' then
      insert into public.guardian_students(profile_id,student_id,verified_by) select uid,student_id,(select id from public.profiles where role='admin' and active order by created_at limit 1) from private.school_links where source_id=src.source_id on conflict do nothing;
      insert into private.asaas_payers(profile_id,environment,customer_id) select uid,environment,customer_id from private.school_payers where source_id=src.source_id on conflict(profile_id,environment) do nothing;
    end if;
  end if;
  if p_action='manage_user' and profile_role='guardian' and p_input->>'student_id' is not null then
    insert into public.guardian_students(profile_id,student_id,verified_by) values(uid,(p_input->>'student_id')::uuid,actor) on conflict do nothing;
  end if;
  if p_action='manage_user' and profile_role='guardian' and src.source_id is not null then
    update private.school_actors set profile_id=uid,email=user_email,provisioning_error=null where source_id=src.source_id;
    insert into public.guardian_students(profile_id,student_id,verified_by) select uid,student_id,actor from private.school_links where source_id=src.source_id on conflict do nothing;
    insert into private.asaas_payers(profile_id,environment,customer_id) select uid,environment,customer_id from private.school_payers where source_id=src.source_id on conflict(profile_id,environment) do nothing;
  end if;
  insert into private.audit_events(actor_id,action,entity_id) values(actor,'auth.'||p_action,uid);
  return jsonb_build_object('id',uid);
end;
$$;
create function public.cantina_service_access(p_action text,p_input jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select private.cantina_service_access(p_action,p_input); $$;
revoke execute on function private.cantina_service_access(text,jsonb),public.cantina_service_access(text,jsonb) from public,anon,authenticated;
grant execute on function private.cantina_service_access(text,jsonb),public.cantina_service_access(text,jsonb) to service_role;
