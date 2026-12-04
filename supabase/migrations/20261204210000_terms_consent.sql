-- ─────────────────────────────────────────────────────────────────────────────
-- 약관 동의
--   · 로그인 후 이용약관 · 개인정보 수집/이용 · 만 14세 이상 확인에 동의해야 이용 가능
--   · 동의 기록(버전·시각)을 남김. 약관이 개정되면 앱이 다시 동의를 받음
--   · 동의하지 않으면 방금 생성된 계정을 즉시 삭제 (동의 없이 개인정보를 보관하지 않음)
--   · 동의하지 않은 채 떠난 계정은 하루 뒤 자동 삭제
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.profiles
  add column terms_version   text check (terms_version is null or char_length(terms_version) <= 32),
  add column privacy_version text check (privacy_version is null or char_length(privacy_version) <= 32),
  add column agreed_at       timestamptz;

grant select (terms_version, privacy_version, agreed_at) on public.profiles to authenticated;

-- 동의 전 계정도 다른 사람에게 보이지 않게
drop policy "프로필: 정상 계정은 누구나, 탈퇴 대기 계정은 본인만" on public.profiles;
create policy "프로필: 동의 완료·정상 계정은 누구나, 그 외는 본인만"
  on public.profiles for select to anon, authenticated
  using (
    (deletion_scheduled_for is null and agreed_at is not null)
    or id = (select auth.uid())
  );

create or replace function public.accept_terms(p_terms_version text, p_privacy_version text, p_over_14 boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_over_14 is not true then
    raise exception 'age_required' using errcode = 'P0001';
  end if;
  if coalesce(char_length(p_terms_version), 0) not between 1 and 32
     or coalesce(char_length(p_privacy_version), 0) not between 1 and 32 then
    raise exception 'invalid_version' using errcode = 'P0001';
  end if;
  update public.profiles
     set terms_version = p_terms_version,
         privacy_version = p_privacy_version,
         agreed_at = now()
   where id = (select auth.uid())
     and deletion_scheduled_for is null;
  if not found then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- 처음 동의 단계에서 거부 → 계정 즉시 삭제. 이미 동의한 적 있는 계정은 여기로 삭제할 수 없음(탈퇴 절차 사용)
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
  delete from auth.users where id = v_uid;
end;
$$;

-- 활동 가능 = 동의 완료 + 탈퇴 대기 아님
create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and deletion_scheduled_for is null and agreed_at is not null
  );
$$;

-- 자동 삭제: 탈퇴 기한 경과 + 하루 넘게 동의하지 않은 계정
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
       and (
         (p.deletion_scheduled_for is not null and p.deletion_scheduled_for <= now())
         or (p.agreed_at is null and p.created_at <= now() - interval '1 day')
       )
    returning u.id
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;

revoke all on function public.accept_terms(text, text, boolean) from public, anon;
revoke all on function public.decline_terms() from public, anon;
grant execute on function public.accept_terms(text, text, boolean) to authenticated;
grant execute on function public.decline_terms() to authenticated;
