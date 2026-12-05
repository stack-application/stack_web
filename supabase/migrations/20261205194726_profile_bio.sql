-- 프로필 소개 글: 설정 > 프로필에서 쓰고 프로필 화면 이름 아래에 보임
-- · profiles.bio (160자, 줄바꿈은 3번까지 · 빈 줄 여러 개는 하나로), 쓰기는 set_profile_bio 로만

alter table public.profiles
  add column bio text check (bio is null or (char_length(bio) between 1 and 160 and bio !~ '[\x00-\x09\x0b-\x1f\x7f]'));
grant select (bio) on public.profiles to anon, authenticated;

create function public.set_profile_bio(p_bio text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me  uuid := (select auth.uid());
  v_bio text;
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- 줄 끝 공백 · 제어 문자 빼고, 빈 줄 여러 개는 하나로
  v_bio := regexp_replace(coalesce(p_bio, ''), '[\r\t\x00-\x08\x0b-\x1f\x7f]', '', 'g');
  v_bio := regexp_replace(v_bio, ' +\n', E'\n', 'g');
  v_bio := regexp_replace(v_bio, '\n{3,}', E'\n\n', 'g');
  v_bio := btrim(v_bio, E' \n');
  if v_bio = '' then
    v_bio := null;
  elsif char_length(v_bio) > 160 or char_length(v_bio) - char_length(replace(v_bio, E'\n', '')) > 3 then
    raise exception 'invalid_bio' using errcode = 'P0001';
  end if;
  update public.profiles set bio = v_bio where id = v_me;
  return v_bio;
end;
$$;
revoke all on function public.set_profile_bio(text) from public, anon;
grant execute on function public.set_profile_bio(text) to authenticated;
