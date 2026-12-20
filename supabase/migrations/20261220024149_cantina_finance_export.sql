-- Bounded, stable keyset pages allow full financial exports without exposing test sales.
create function private.admin_finance_export(p_kind text,p_from date,p_to date,p_cursor_at timestamptz default null,p_cursor_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.is_staff(array['admin']) then raise exception 'Acesso administrativo obrigatório.'; end if;
  if p_from is null or p_to is null or p_to<p_from or p_to>p_from+366 or ((p_cursor_at is null)<>(p_cursor_id is null)) then raise exception 'Período ou cursor inválido.'; end if;
  if p_kind='orders' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'student',s.name,'service_date',o.service_date,'created_at',o.created_at,'channel',o.channel,'total_cents',o.total_cents,'status',o.status) order by o.created_at desc,o.id desc),'[]')
      from (select o.* from public.orders o join public.wallets w on w.student_id=o.student_id where not w.test_topups_enabled and o.service_date between p_from and p_to and (p_cursor_at is null or (o.created_at,o.id)<(p_cursor_at,p_cursor_id)) order by o.created_at desc,o.id desc limit 500) o join public.students s on s.id=o.student_id);
  elsif p_kind='receipts' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'student',s.name,'payment_id',t.provider_payment_id,'gross_cents',t.gross_cents,'net_cents',t.net_cents,'status',t.status,'created_at',t.created_at,'credited_at',t.credited_at) order by t.created_at desc,t.id desc),'[]')
      from (select t.* from public.topups t join private.pix_topup_intents i on i.topup_id=t.id and i.environment='production' where (coalesce(t.credited_at,t.created_at) at time zone 'America/Sao_Paulo')::date between p_from and p_to and (p_cursor_at is null or (t.created_at,t.id)<(p_cursor_at,p_cursor_id)) order by t.created_at desc,t.id desc limit 500) t join public.students s on s.id=t.student_id);
  end if;
  raise exception 'Exportação inválida.';
end;
$$;
create function public.admin_finance_export(p_kind text,p_from date,p_to date,p_cursor_at timestamptz default null,p_cursor_id uuid default null)
returns jsonb language sql security invoker set search_path='' as $$ select private.admin_finance_export(p_kind,p_from,p_to,p_cursor_at,p_cursor_id); $$;
revoke execute on function private.admin_finance_export(text,date,date,timestamptz,uuid),public.admin_finance_export(text,date,date,timestamptz,uuid) from public,anon;
grant execute on function private.admin_finance_export(text,date,date,timestamptz,uuid),public.admin_finance_export(text,date,date,timestamptz,uuid) to authenticated;
