create or replace function private.resolve_student_card(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target_student uuid;
begin
  if not private.is_staff(array['admin','cashier']) then raise exception 'Acesso negado.'; end if;
  if length(coalesce(p_token,'')) not between 32 and 200 then raise exception 'Cartão inválido.'; end if;

  -- A venda e a revogação da carteirinha são ordenadas pelo lock da mesma linha.
  select c.student_id into target_student
    from private.student_cards c join public.students s on s.id=c.student_id
    where c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and c.revoked_at is null and s.active
    for share of c;
  if target_student is null then raise exception 'Cartão inválido.'; end if;
  return target_student;
end;
$$;

create function private.checkout_preorder(p_student_id uuid,p_items jsonb,p_slot_id uuid,p_channel text,p_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if p_channel = 'pos' then raise exception 'Leia a carteirinha para registrar a venda.'; end if;
  if p_channel is distinct from 'preorder' then raise exception 'Canal inválido.'; end if;
  return private.checkout(p_student_id,p_items,p_slot_id,'preorder',p_key);
end;
$$;

create function private.checkout_by_card(p_token text,p_items jsonb,p_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target_student uuid;
begin
  target_student := private.resolve_student_card(p_token);
  return private.checkout(target_student,p_items,null,'pos',p_key);
end;
$$;

create or replace function public.place_order(p_student_id uuid,p_items jsonb,p_slot_id uuid,p_channel text,p_key uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.checkout_preorder(p_student_id,p_items,p_slot_id,p_channel,p_key);
$$;

create function public.place_card_order(p_token text,p_items jsonb,p_key uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.checkout_by_card(p_token,p_items,p_key);
$$;

revoke execute on function private.checkout(uuid,jsonb,uuid,text,uuid) from public,anon,authenticated;
revoke execute on function private.checkout_preorder(uuid,jsonb,uuid,text,uuid),
  private.checkout_by_card(text,jsonb,uuid), public.place_card_order(text,jsonb,uuid) from public,anon;
grant execute on function private.checkout_preorder(uuid,jsonb,uuid,text,uuid),
  private.checkout_by_card(text,jsonb,uuid), public.place_card_order(text,jsonb,uuid) to authenticated;
