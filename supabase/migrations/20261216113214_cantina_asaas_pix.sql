create table private.asaas_payers (
  profile_id uuid not null references public.profiles(id),
  environment text not null check (environment in ('sandbox', 'production')),
  customer_id text not null check (customer_id ~ '^cus_[a-zA-Z0-9_-]{1,120}$'),
  primary key (profile_id, environment)
);

create table private.pix_topup_intents (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id),
  student_id uuid not null references public.students(id),
  environment text not null check (environment in ('sandbox', 'production')),
  customer_id text not null,
  amount_cents integer not null check (amount_cents between 1000 and 20000),
  request_key uuid not null,
  state text not null default 'issuing' check (state in ('issuing', 'linked', 'rejected')),
  topup_id uuid unique references public.topups(id),
  created_at timestamptz not null default now(),
  unique (requested_by, environment, request_key),
  check ((state = 'linked') = (topup_id is not null))
);

create index pix_topup_intents_student_idx on private.pix_topup_intents(student_id);
create index pix_topup_intents_open_idx on private.pix_topup_intents(requested_by, student_id, environment, created_at desc)
  where state <> 'rejected';

alter table private.asaas_payers enable row level security;
alter table private.pix_topup_intents enable row level security;
revoke all on private.asaas_payers, private.pix_topup_intents from public, anon, authenticated;
grant select on public.topups to service_role;

create function private.begin_pix_topup(p_guardian_id uuid, p_student_id uuid, p_environment text, p_amount_cents integer, p_request_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  intent private.pix_topup_intents;
  payer text;
  payment public.topups;
  should_issue boolean := false;
begin
  if p_environment is null or p_environment not in ('sandbox','production') or p_request_key is null
    or p_amount_cents is null or p_amount_cents not between 1000 and 20000 then
    raise exception 'Recarga Pix inválida.';
  end if;

  if not exists(select 1 from public.guardian_students gs
    join public.profiles p on p.id=gs.profile_id and p.active and p.role='guardian'
    join public.students s on s.id=gs.student_id and s.active
    join public.wallets w on w.student_id=s.id
    where gs.profile_id=p_guardian_id and gs.student_id=p_student_id) then
    raise exception 'Vínculo não autorizado.';
  end if;

  -- Serializa novas intenções do responsável para este aluno sem travar a carteira durante chamadas externas.
  perform pg_advisory_xact_lock(hashtextextended(p_guardian_id::text || ':' || p_student_id::text || ':' || p_environment, 0));

  select * into intent from private.pix_topup_intents
    where requested_by=p_guardian_id and environment=p_environment and request_key=p_request_key;
  if found and (intent.student_id<>p_student_id or intent.amount_cents<>p_amount_cents) then
    raise exception 'Chave de recarga reutilizada com dados diferentes.';
  end if;
  if intent.id is null then
    select i.* into intent from private.pix_topup_intents i
      left join public.topups t on t.id=i.topup_id
      where i.requested_by=p_guardian_id and i.student_id=p_student_id and i.environment=p_environment
        and i.state<>'rejected' and (i.state='issuing' or t.status='pending')
      order by i.created_at desc limit 1;
  end if;

  if intent.id is null then
    select customer_id into payer from private.asaas_payers where profile_id=p_guardian_id and environment=p_environment;
    if not found then raise exception 'Cadastro de pagamento pendente.'; end if;
    if p_environment='production' and exists(select 1 from public.wallets where student_id=p_student_id and test_topups_enabled) then
      raise exception 'Recarga real indisponível para carteira de teste.';
    end if;
    if p_environment='sandbox' and not exists(select 1 from public.wallets where student_id=p_student_id and test_topups_enabled) then
      raise exception 'Pix de teste disponível apenas para carteira de homologação.';
    end if;
    insert into private.pix_topup_intents(requested_by,student_id,environment,customer_id,amount_cents,request_key)
      values(p_guardian_id,p_student_id,p_environment,payer,p_amount_cents,p_request_key) returning * into intent;
    should_issue := true;
  elsif intent.topup_id is not null then
    select * into payment from public.topups where id=intent.topup_id;
  end if;

  return jsonb_build_object('reference', 'cantina-topup:' || intent.id, 'shouldIssue', should_issue,
    'customerId', intent.customer_id, 'amountCents', intent.amount_cents, 'state', intent.state,
    'topupId', intent.topup_id, 'paymentId', payment.provider_payment_id, 'paymentStatus', payment.status);
end;
$$;

create function private.link_pix_topup(p_reference text, p_environment text, p_payment_id text, p_customer_id text, p_amount_cents integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  intent private.pix_topup_intents;
  linked_id uuid;
begin
  if p_reference is null or p_reference !~ '^cantina-topup:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  select * into intent from private.pix_topup_intents
    where id=split_part(p_reference, ':', 2)::uuid and environment=p_environment for update;
  if not found then return null; end if;
  if p_customer_id is distinct from intent.customer_id or p_amount_cents is distinct from intent.amount_cents
    or p_payment_id is null or p_payment_id !~ '^pay_[a-zA-Z0-9_-]{1,120}$' or intent.state='rejected' then
    raise exception 'Cobrança Pix divergente.';
  end if;
  if intent.topup_id is not null then
    if not exists(select 1 from public.topups where id=intent.topup_id and provider_payment_id=p_payment_id) then
      raise exception 'Já existe outra cobrança para esta recarga.';
    end if;
    return intent.topup_id;
  end if;
  insert into public.topups(student_id,requested_by,provider_payment_id,gross_cents)
    values(intent.student_id,intent.requested_by,p_payment_id,intent.amount_cents) returning id into linked_id;
  update private.pix_topup_intents set state='linked', topup_id=linked_id where id=intent.id;
  return linked_id;
end;
$$;

create function private.reject_pix_topup(p_reference text, p_environment text)
returns void language sql security definer set search_path = '' as $$
  update private.pix_topup_intents set state='rejected'
    where p_reference='cantina-topup:' || id and environment=p_environment and state='issuing';
$$;

create function public.begin_pix_topup(p_guardian_id uuid, p_student_id uuid, p_environment text, p_amount_cents integer, p_request_key uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.begin_pix_topup(p_guardian_id, p_student_id, p_environment, p_amount_cents, p_request_key);
$$;
create function public.link_pix_topup(p_reference text, p_environment text, p_payment_id text, p_customer_id text, p_amount_cents integer)
returns uuid language sql security invoker set search_path = '' as $$
  select private.link_pix_topup(p_reference, p_environment, p_payment_id, p_customer_id, p_amount_cents);
$$;
create function public.reject_pix_topup(p_reference text, p_environment text)
returns void language sql security invoker set search_path = '' as $$
  select private.reject_pix_topup(p_reference, p_environment);
$$;

create function private.is_pix_topup(p_payment_id text, p_environment text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.topups t join private.pix_topup_intents i on i.topup_id=t.id
    where t.provider_payment_id=p_payment_id and i.environment=p_environment);
$$;
create function public.is_pix_topup(p_payment_id text, p_environment text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.is_pix_topup(p_payment_id, p_environment);
$$;

revoke execute on function public.begin_pix_topup(uuid,uuid,text,integer,uuid),
  public.link_pix_topup(text,text,text,text,integer), public.reject_pix_topup(text,text),
  private.begin_pix_topup(uuid,uuid,text,integer,uuid), private.link_pix_topup(text,text,text,text,integer),
  private.reject_pix_topup(text,text), public.is_pix_topup(text,text), private.is_pix_topup(text,text) from public,anon,authenticated;
grant execute on function public.begin_pix_topup(uuid,uuid,text,integer,uuid),
  public.link_pix_topup(text,text,text,text,integer), public.reject_pix_topup(text,text),
  private.begin_pix_topup(uuid,uuid,text,integer,uuid), private.link_pix_topup(text,text,text,text,integer),
  private.reject_pix_topup(text,text), public.is_pix_topup(text,text), private.is_pix_topup(text,text) to service_role;
