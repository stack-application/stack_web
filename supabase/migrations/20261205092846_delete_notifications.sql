-- 알림 골라 지우기 (내 것만)
create function public.delete_notifications(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then
    raise exception 'invalid_ids' using errcode = 'P0001';
  end if;
  delete from public.notifications where user_id = (select auth.uid()) and id = any (p_ids);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.delete_notifications(uuid[]) from public, anon;
grant execute on function public.delete_notifications(uuid[]) to authenticated;
