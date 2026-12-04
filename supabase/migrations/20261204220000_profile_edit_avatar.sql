-- ─────────────────────────────────────────────────────────────────────────────
-- 프로필 수정 (닉네임 · @아이디) + 프로필 사진
--
--   · @아이디: 영소문자/숫자/밑줄 3~20자, 중복 불가, 예약어 불가
--   · 닉네임: 앞뒤 공백 제거, 연속 공백 하나로, 제어 문자 불가, 1~40자
--   · 프로필 사진: avatars 버킷의 <내 uid>/<uuid>.webp 만 (잘라서 webp 로 변환해 올림)
--     → profiles.avatar_path. 없으면 Google 사진(avatar_url)
--   · 수정은 동의 완료 · 정상 계정만 (is_account_active)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.profiles
  add column avatar_path text
    check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');

grant select (avatar_path) on public.profiles to anon, authenticated;

-- 1) 예약어 ─────────────────────────────────────────────────────────────────
create or replace function private.is_reserved_handle(p_handle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_handle = any (array[
    'admin', 'administrator', 'root', 'system', 'sysadmin', 'staff', 'mod', 'moderator', 'support', 'help',
    'stack', 'stacks', 'stackhq', 'stack_official', 'stackofficial', 'official', 'team', 'security',
    'me', 'my', 'you', 'user', 'users', 'profile', 'profiles', 'account', 'accounts',
    'settings', 'setting', 'login', 'logout', 'signin', 'signup', 'register', 'auth', 'oauth', 'callback',
    'api', 'app', 'www', 'mail', 'email', 'new', 'explore', 'search', 'notifications', 'feed', 'home',
    'terms', 'privacy', 'legal', 'about', 'blog', 'status', 'null', 'undefined', 'anonymous', 'guest', 'everyone', 'here'
  ]);
$$;

-- 2) @아이디 사용 가능 여부 (입력하는 동안 실시간 확인용) ──────────────────────
--    결과: ok · mine(지금 내 아이디) · invalid · reserved · taken
create or replace function public.check_handle(p_handle text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_handle text := lower(btrim(coalesce(p_handle, '')));
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_handle !~ '^[a-z0-9_]{3,20}$' then
    return 'invalid';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and handle = v_handle) then
    return 'mine';
  end if;
  if private.is_reserved_handle(v_handle) then
    return 'reserved';
  end if;
  if exists (select 1 from public.profiles where handle = v_handle) then
    return 'taken';
  end if;
  return 'ok';
end;
$$;

-- 3) 닉네임 · @아이디 저장 ─────────────────────────────────────────────────────
create or replace function public.update_my_profile(p_display_name text, p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_name   text := regexp_replace(btrim(coalesce(p_display_name, '')), '\s+', ' ', 'g');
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

-- 4) 프로필 사진 지정 (null = Google 사진으로). 이전 사진 경로를 돌려줌 → 앱이 저장소에서 삭제
create or replace function public.set_my_avatar(p_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  if p_path is not null then
    if p_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.webp$') then
      raise exception 'invalid_avatar' using errcode = 'P0001';
    end if;
    -- 실제로 본인이 올린 파일만
    if not exists (
      select 1 from storage.objects
      where bucket_id = 'avatars' and name = p_path and owner_id = v_uid::text
    ) then
      raise exception 'invalid_avatar' using errcode = 'P0001';
    end if;
  end if;

  select avatar_path into v_old from public.profiles where id = v_uid;
  update public.profiles set avatar_path = p_path where id = v_uid;
  return case when v_old is distinct from p_path then v_old end;
end;
$$;

revoke all on function public.check_handle(text) from public, anon;
revoke all on function public.update_my_profile(text, text) from public, anon;
revoke all on function public.set_my_avatar(text) from public, anon;
grant execute on function public.check_handle(text) to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.set_my_avatar(text) to authenticated;

-- 5) 저장소: avatars 버킷 ────────────────────────────────────────────────────
-- 잘라서 webp 로 올리므로 webp 만, 1MB 까지 (보통 30~100KB)
update storage.buckets
   set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp']
 where id = 'avatars';

create policy "프로필 사진: 본인 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_account_active()
  );

create policy "프로필 사진: 본인 파일 조회"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "프로필 사진: 본인 파일 삭제"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 6) 계정 삭제를 한 곳으로 모음: 사진 기록까지 함께 지움 ─────────────────────────
--    (SQL 로는 저장소 메타데이터만 지울 수 있음 → 즉시 접근 불가. 실제 파일 정리는 별도 작업)
create or replace function private.delete_accounts(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects
   where bucket_id = 'avatars'
     and (owner_id = any (select unnest(p_ids)::text) or (storage.foldername(name))[1] = any (select unnest(p_ids)::text));
  perform set_config('storage.allow_delete_query', 'false', true);
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function private.purge_deleted_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.delete_accounts(array(
    select p.id from public.profiles p
     where (p.deletion_scheduled_for is not null and p.deletion_scheduled_for <= now())
        or (p.agreed_at is null and p.created_at <= now() - interval '1 day')
  ));
end;
$$;

create or replace function public.cancel_account_deletion()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_at  timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select deletion_scheduled_for into v_at from public.profiles where id = v_uid;
  if v_at is null then
    return;
  end if;
  if v_at <= now() then
    perform private.delete_accounts(array[v_uid]);
    raise exception 'account_deleted' using errcode = 'P0001';
  end if;
  update public.profiles set deletion_scheduled_for = null where id = v_uid;
end;
$$;

create or replace function public.decline_terms()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and agreed_at is not null) then
    raise exception 'already_agreed' using errcode = 'P0001';
  end if;
  perform private.delete_accounts(array[v_uid]);
end;
$$;
