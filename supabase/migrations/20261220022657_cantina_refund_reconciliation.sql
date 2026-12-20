-- Full refunds are settled only after an authenticated Asaas event and an administrator's review.
alter table public.topups drop constraint topups_status_check;
alter table public.topups add constraint topups_status_check check (status in ('pending','confirmed','review_required','refunded'));
alter table public.wallet_entries drop constraint wallet_entries_kind_check;
alter table public.wallet_entries drop constraint wallet_entries_check;
alter table public.wallet_entries add constraint wallet_entries_kind_check check(kind in ('topup','purchase','reversal','refund'));
alter table public.wallet_entries add constraint wallet_entries_sign_check check((kind in ('purchase','refund') and amount_cents<0) or (kind in ('topup','reversal') and amount_cents>0));

create function private.settle_pix_refund(p_topup_id uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare payment public.topups; wallet public.wallets; debit bigint;
begin
  if not private.is_staff(array['admin']) then raise exception 'Acesso administrativo obrigatório.'; end if;
  if length(trim(coalesce(p_reason,'')))<5 then raise exception 'Informe o motivo da conciliação.'; end if;
  select * into payment from public.topups where id=p_topup_id for update;
  if payment.id is null or not exists(select 1 from private.pix_topup_intents i where i.topup_id=payment.id) then raise exception 'Recarga Pix não encontrada.'; end if;
  if payment.status='refunded' then return jsonb_build_object('settled',true,'duplicate',true); end if;
  if payment.status<>'review_required' or not exists(select 1 from private.provider_events e where e.payment_id=payment.provider_payment_id and e.event_type='PAYMENT_REFUNDED' and e.result='review_required') then
    raise exception 'Aguarde a confirmação do estorno integral pelo Asaas.';
  end if;
  select * into strict wallet from public.wallets where student_id=payment.student_id for update;
  debit := case when payment.credited_at is null then 0 else payment.gross_cents end;
  if debit>wallet.balance_cents then raise exception 'Saldo insuficiente para conciliar o estorno. A carteira permanece bloqueada para conferência.'; end if;
  if debit>0 then
    insert into public.wallet_entries(student_id,kind,amount_cents,balance_after_cents,reference_id)
      values(payment.student_id,'refund',-debit,wallet.balance_cents-debit,payment.id);
  end if;
  update public.topups set status='refunded' where id=payment.id;
  update public.wallets set balance_cents=balance_cents-debit,blocked=exists(select 1 from public.topups t where t.student_id=payment.student_id and t.status='review_required') where student_id=payment.student_id;
  insert into private.audit_events(actor_id,action,entity_id,detail) values(auth.uid(),'topup.refund_settled',payment.id,jsonb_build_object('reason',trim(p_reason),'debit_cents',debit));
  return jsonb_build_object('settled',true,'duplicate',false,'debited_cents',debit);
end;
$$;
create function public.settle_pix_refund(p_topup_id uuid,p_reason text) returns jsonb
language sql security invoker set search_path='' as $$ select private.settle_pix_refund(p_topup_id,p_reason); $$;
revoke execute on function private.settle_pix_refund(uuid,text),public.settle_pix_refund(uuid,text) from public,anon;
grant execute on function private.settle_pix_refund(uuid,text),public.settle_pix_refund(uuid,text) to authenticated;

create or replace function private.review_payment_event(p_event_id text,p_event_type text,p_payment_id text,p_freeze boolean)
returns void language plpgsql security definer set search_path='' as $$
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
  if p_freeze and topup.id is not null and topup.status<>'refunded' then
    update public.wallets set blocked=true where student_id=topup.student_id;
    update public.topups set status='review_required' where id=topup.id;
    insert into private.audit_events(action,entity_id) values('topup.review_required',topup.id);
  end if;
end;
$$;
