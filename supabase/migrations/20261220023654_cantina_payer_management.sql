create index guardian_students_verified_by_idx on public.guardian_students(verified_by);
drop policy products_admin on public.products;

create function private.admin_payer_registry() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_staff(array['admin']) then raise exception 'Acesso administrativo obrigatório.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('profile_id',p.id,'production',exists(select 1 from private.asaas_payers a where a.profile_id=p.id and environment='production'),'sandbox',exists(select 1 from private.asaas_payers a where a.profile_id=p.id and environment='sandbox'))),'[]') from public.profiles p where p.role='guardian');
end;
$$;
create function public.admin_payer_registry() returns jsonb
language sql security invoker set search_path='' as $$ select private.admin_payer_registry(); $$;
revoke execute on function private.admin_payer_registry(),public.admin_payer_registry() from public,anon;
grant execute on function private.admin_payer_registry(),public.admin_payer_registry() to authenticated;

-- The Edge Function has already matched the Asaas customer's email to the Auth identity.
create function private.confirm_admin_payer(p_actor uuid,p_profile_id uuid,p_environment text,p_customer_id text,p_email text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin' and active) then raise exception 'Acesso administrativo obrigatório.'; end if;
  if not exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.id=p_profile_id and p.active and p.role='guardian' and u.email_confirmed_at is not null and lower(u.email)=lower(p_email)) then raise exception 'Identidade do responsável não confirmada.'; end if;
  if p_environment not in ('production','sandbox') or p_customer_id !~ '^cus_[a-zA-Z0-9_-]{1,120}$' then raise exception 'Cadastro de pagamento inválido.'; end if;
  insert into private.asaas_payers(profile_id,environment,customer_id) values(p_profile_id,p_environment,p_customer_id)
    on conflict(profile_id,environment) do update set customer_id=excluded.customer_id;
  insert into private.audit_events(actor_id,action,entity_id,detail) values(p_actor,'asaas.payer_verified',p_profile_id,jsonb_build_object('environment',p_environment,'customer_id',p_customer_id));
end;
$$;
create function public.confirm_admin_payer(p_actor uuid,p_profile_id uuid,p_environment text,p_customer_id text,p_email text) returns void
language sql security invoker set search_path='' as $$ select private.confirm_admin_payer(p_actor,p_profile_id,p_environment,p_customer_id,p_email); $$;
revoke execute on function private.confirm_admin_payer(uuid,uuid,text,text,text),public.confirm_admin_payer(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function private.confirm_admin_payer(uuid,uuid,text,text,text),public.confirm_admin_payer(uuid,uuid,text,text,text) to service_role;
