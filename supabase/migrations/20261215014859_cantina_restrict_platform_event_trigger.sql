-- Supabase may preinstall this PostgreSQL event trigger function on hosted projects.
-- Its trigger remains enabled. Application roles do not need permission to execute it.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
