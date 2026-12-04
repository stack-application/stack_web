-- ─────────────────────────────────────────────────────────────────────────────
-- 로그인 · 프로필 · 회원 탈퇴
--
--   · 가입은 Google OAuth 만 허용 (이메일/전화 가입은 DB 에서 거부 — 대시보드 설정이 풀려도 안전)
--   · 가입하면 profiles 행이 자동 생성
--   · 탈퇴 = 3일 유예 후 완전 삭제. 유예 중에는 다른 사람에게 보이지 않고, 본인은 복구 가능
--     (개인정보 보호법: 지체 없이 파기 — 표준 개인정보 보호지침상 5일 이내)
--   · 기한이 지난 계정은 pg_cron 이 10분마다 auth.users 에서 삭제 → 모든 개인 데이터 cascade 삭제
-- ─────────────────────────────────────────────────────────────────────────────

-- 1) 프로필 ───────────────────────────────────────────────────────────────────
create table public.profiles (
  id                      uuid primary key references auth.users (id) on delete cascade,
  handle                  text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  display_name            text not null check (char_length(display_name) between 1 and 40),
  avatar_url              text check (avatar_url is null or (avatar_url ~ '^https://' and char_length(avatar_url) <= 1024)),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  -- 탈퇴 예정 시각 (null = 정상 계정)
  deletion_scheduled_for  timestamptz
);
alter table public.profiles enable row level security;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

-- 컬럼 단위 권한: 공개 정보만 누구나, 탈퇴 정보는 로그인 사용자(=사실상 본인, RLS 로 제한)
grant select (id, handle, display_name, avatar_url, created_at) on public.profiles to anon, authenticated;
grant select (updated_at, deletion_scheduled_for) on public.profiles to authenticated;
-- INSERT/UPDATE/DELETE 권한은 주지 않음 → 생성·탈퇴·복구는 아래 함수로만

create policy "프로필: 정상 계정은 누구나, 탈퇴 대기 계정은 본인만"
  on public.profiles for select to anon, authenticated
  using (deletion_scheduled_for is null or id = (select auth.uid()));

-- 실시간: 내 프로필 변경(탈퇴 예약/복구 등)이 모든 탭에 즉시 반영
alter publication supabase_realtime add table public.profiles;

-- 2) 프로필 생성 (가입 트리거 + 누락 시 보정용 함수가 공유) ──────────────────
create or replace function private.create_profile(p_user auth.users)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text;
  v_avatar text;
  v_base   text;
  v_handle text;
  v_try    int := 0;
begin
  if exists (select 1 from public.profiles where id = p_user.id) then
    return;
  end if;

  v_name := left(coalesce(
    nullif(btrim(p_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(p_user.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(p_user.email, ''), '@', 1), ''),
    'Stack 사용자'
  ), 40);

  v_avatar := coalesce(p_user.raw_user_meta_data ->> 'avatar_url', p_user.raw_user_meta_data ->> 'picture');
  if v_avatar is null or v_avatar !~ '^https://' or char_length(v_avatar) > 1024 then
    v_avatar := null;
  end if;

  -- 핸들: 이메일 앞부분에서 영숫자/밑줄만, 3~14자. 겹치면 _xxxx 를 붙임
  v_base := left(lower(regexp_replace(split_part(coalesce(p_user.email, ''), '@', 1), '[^a-zA-Z0-9_]', '', 'g')), 14);
  if char_length(v_base) < 3 then
    v_base := 'user';
  end if;
  v_handle := v_base;
  while exists (select 1 from public.profiles where handle = v_handle) loop
    v_try := v_try + 1;
    if v_try > 50 then
      raise exception 'handle_generation_failed';
    end if;
    v_handle := v_base || '_' || substr(md5(gen_random_uuid()::text), 1, 4);
  end loop;

  insert into public.profiles (id, handle, display_name, avatar_url)
  values (p_user.id, v_handle, v_name, v_avatar);
end;
$$;

-- 3) 가입 트리거: Google 외 가입 거부 + 프로필 생성 ────────────────────────────
create or replace function private.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', '') in ('email', 'phone')
     or coalesce(new.is_anonymous, false) then
    raise exception 'Stack 은 Google 로그인만 지원합니다.' using errcode = 'P0001';
  end if;
  perform private.create_profile(new);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.on_auth_user_created();

-- 4) 로그인 사용자용 함수 ──────────────────────────────────────────────────────

-- 프로필이 없을 때(트리거 이전 가입자, 계정 연결 등) 보정. Google 연결 계정만
create or replace function public.ensure_my_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user auth.users;
begin
  select * into v_user from auth.users where id = (select auth.uid());
  if v_user.id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not coalesce(v_user.raw_app_meta_data -> 'providers' ? 'google', false) then
    raise exception 'google_required' using errcode = 'P0001';
  end if;
  perform private.create_profile(v_user);
end;
$$;

-- 탈퇴 요청: 3일 뒤 삭제 예약. 이미 예약돼 있으면 기존 시각 유지
create or replace function public.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  update public.profiles
     set deletion_scheduled_for = coalesce(deletion_scheduled_for, now() + interval '3 days')
   where id = (select auth.uid())
  returning deletion_scheduled_for into v_at;
  if v_at is null then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  return v_at;
end;
$$;

-- 탈퇴 취소(복구): 기한 전에만 가능. 기한이 지났으면 즉시 삭제 처리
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
    delete from auth.users where id = v_uid;
    raise exception 'account_deleted' using errcode = 'P0001';
  end if;
  update public.profiles set deletion_scheduled_for = null where id = v_uid;
end;
$$;

-- 앞으로 만들 테이블의 쓰기 정책에서 사용: 탈퇴 대기 중이면 false
create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and deletion_scheduled_for is null
  );
$$;

revoke all on function public.ensure_my_profile() from public, anon;
revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
revoke all on function public.is_account_active() from public;
grant execute on function public.ensure_my_profile() to authenticated;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;
grant execute on function public.is_account_active() to anon, authenticated;

-- 5) 기한 지난 계정 완전 삭제 (10분마다) ──────────────────────────────────────
create or replace function private.purge_deleted_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with gone as (
    delete from auth.users u
     using public.profiles p
     where p.id = u.id
       and p.deletion_scheduled_for is not null
       and p.deletion_scheduled_for <= now()
    returning u.id
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;

create extension if not exists pg_cron;

select cron.schedule(
  'stack-purge-deleted-accounts',
  '*/10 * * * *',
  $$select private.purge_deleted_accounts()$$
);
