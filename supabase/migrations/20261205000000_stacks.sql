-- ─────────────────────────────────────────────────────────────────────────────
-- Stack (커뮤니티) 만들기
--
--   · stacks: 주소(slug) · 이름 · 로고(사진 또는 첫 글자 + 색) · 만든 사람
--   · stack_members: 소속. 만든 사람은 owner (클래스=역할 기능은 이후 단계에서 확장)
--   · 주소: 영문 소문자·숫자·하이픈 3~32자, 처음/끝 하이픈 불가, 하이픈 연속 불가, 중복·예약어 불가
--   · 만들기는 create_stack 함수로만 (정상 계정, 1인당 20개까지)
--   · 로고 사진: stack-logos 버킷의 <내 uid>/<uuid>.(webp|jpg)
-- ─────────────────────────────────────────────────────────────────────────────

create table public.stacks (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique
              check (slug ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$' and slug !~ '--'),
  name        text not null check (char_length(name) between 1 and 40 and name !~ '[[:cntrl:]]'),
  logo_path   text check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'),
  logo_color  text not null default '#83A1F3' check (logo_color ~ '^#[0-9A-Fa-f]{6}$'),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.stacks enable row level security;
create index stacks_owner_idx on public.stacks (owner_id);
create trigger stacks_touch_updated_at before update on public.stacks
  for each row execute function private.touch_updated_at();

create table public.stack_members (
  stack_id  uuid not null references public.stacks (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (stack_id, user_id)
);
alter table public.stack_members enable row level security;
create index stack_members_user_idx on public.stack_members (user_id, joined_at);

-- 공개 커뮤니티: Stack 정보는 누구나 볼 수 있음 (비공개 Stack 은 이후 단계)
grant select (id, slug, name, logo_path, logo_color, owner_id, created_at) on public.stacks to anon, authenticated;
create policy "Stack: 누구나 보기" on public.stacks for select to anon, authenticated using (true);

-- 소속: 지금은 내 소속만 보임
grant select (stack_id, user_id, role, joined_at) on public.stack_members to authenticated;
create policy "소속: 내 것만 보기" on public.stack_members for select to authenticated
  using (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.stacks, public.stack_members;

-- 예약어
create or replace function private.is_reserved_stack_slug(p_slug text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_slug = any (array[
    'new', 'create', 'explore', 'search', 'settings', 'setting', 'login', 'logout', 'signup', 'auth', 'callback',
    'api', 'app', 'admin', 'administrator', 'root', 'system', 'support', 'help', 'official', 'staff', 'mod',
    'moderator', 'security', 'stack', 'stacks', 'stackhq', 'stack-official', 'team', 'about', 'blog', 'status',
    'terms', 'privacy', 'legal', 'notifications', 'feed', 'home', 'me', 'my', 'www', 'mail', 'dev', 'null', 'undefined'
  ]);
$$;

-- 주소 사용 가능 여부 (입력하는 동안 실시간 확인): ok · invalid · reserved · taken
create or replace function public.check_stack_slug(p_slug text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$' or v_slug ~ '--' then
    return 'invalid';
  end if;
  if private.is_reserved_stack_slug(v_slug) then
    return 'reserved';
  end if;
  if exists (select 1 from public.stacks where slug = v_slug) then
    return 'taken';
  end if;
  return 'ok';
end;
$$;

-- 만들기
create or replace function public.create_stack(p_slug text, p_name text, p_logo_path text, p_logo_color text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_slug  text := lower(btrim(coalesce(p_slug, '')));
  v_name  text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_color text := upper(coalesce(p_logo_color, '#83A1F3'));
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  if (select count(*) from public.stacks where owner_id = v_uid) >= 20 then
    raise exception 'stack_limit' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$' or v_slug ~ '--' then
    raise exception 'invalid_slug' using errcode = 'P0001';
  end if;
  if private.is_reserved_stack_slug(v_slug) then
    raise exception 'slug_reserved' using errcode = 'P0001';
  end if;
  if v_color !~ '^#[0-9A-F]{6}$' then
    raise exception 'invalid_color' using errcode = 'P0001';
  end if;
  if p_logo_path is not null then
    if p_logo_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(webp|jpg)$')
       or not exists (select 1 from storage.objects
                       where bucket_id = 'stack-logos' and name = p_logo_path and owner_id = v_uid::text) then
      raise exception 'invalid_logo' using errcode = 'P0001';
    end if;
  end if;

  begin
    insert into public.stacks (slug, name, logo_path, logo_color, owner_id)
    values (v_slug, v_name, p_logo_path, v_color, v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'slug_taken' using errcode = 'P0001';
  end;
  insert into public.stack_members (stack_id, user_id, role) values (v_id, v_uid, 'owner');
  return v_slug;
end;
$$;

revoke all on function public.check_stack_slug(text) from public, anon;
revoke all on function public.create_stack(text, text, text, text) from public, anon;
grant execute on function public.check_stack_slug(text) to authenticated;
grant execute on function public.create_stack(text, text, text, text) to authenticated;

-- 로고 사진 버킷
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stack-logos', 'stack-logos', true, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp', 'image/jpeg'];

create policy "Stack 로고: 본인 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'stack-logos'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_account_active()
  );
create policy "Stack 로고: 본인 파일 조회"
  on storage.objects for select to authenticated
  using (bucket_id = 'stack-logos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Stack 로고: 본인 파일 삭제"
  on storage.objects for delete to authenticated
  using (bucket_id = 'stack-logos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 계정 삭제 시 로고 파일도 정리 (Stack 은 owner_id cascade 로 함께 삭제)
create or replace function private.delete_accounts(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_bucket text;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  foreach v_bucket in array array['avatars', 'stack-logos'] loop
    perform private.enqueue_storage_deletion(v_bucket, array(
      select o.name from storage.objects o
       where o.bucket_id = v_bucket
         and (o.owner_id = any (select unnest(p_ids)::text)
              or (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text))
    ));
  end loop;
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  perform private.process_storage_deletions();
  return v_count;
end;
$$;
