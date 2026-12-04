-- 닉네임 정리 순서 수정: 공백류(탭·줄바꿈 포함)를 먼저 공백 하나로 바꾼 뒤 앞뒤를 자른다
create or replace function public.update_my_profile(p_display_name text, p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_name   text := btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  v_handle text := lower(btrim(coalesce(p_handle, '')));
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_display_name' using errcode = 'P0001';
  end if;
  if v_handle !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'invalid_handle' using errcode = 'P0001';
  end if;
  if private.is_reserved_handle(v_handle)
     and not exists (select 1 from public.profiles where id = v_uid and handle = v_handle) then
    raise exception 'handle_reserved' using errcode = 'P0001';
  end if;

  begin
    update public.profiles set display_name = v_name, handle = v_handle where id = v_uid;
  exception when unique_violation then
    raise exception 'handle_taken' using errcode = 'P0001';
  end;
end;
$$;
