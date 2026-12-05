-- ─────────────────────────────────────────────────────────────────────────────
-- 멤버 · 참여 · 클래스 (디스코드의 역할과 비슷)
--
-- 권한 (5가지): manage_info 기본 정보 · edit_screen 첫 화면 편집 · manage_joins 참여(가입 방식 · 신청 승인 · 초대)
--               manage_members 내보내기 · 차단 · manage_classes 클래스 만들기 · 바꾸기 · 주기
--   · 소유자: 모든 권한 + 소유자만(삭제 · 운영진 지정)   · 운영진: 모든 권한   · 멤버: 가진 클래스 권한의 합
--   · 위계: 클래스는 위가 높음(position 큰 쪽). 소유자 > 운영진 > 모든 클래스
--     운영진이 아닌 관리자는 자기 최고 클래스보다 낮은 클래스 · 멤버만 다룰 수 있고, 자기가 없는 권한은 줄 수 없다
--   · 삭제 예정 Stack · 동의 전/탈퇴 대기 계정은 권한 없음
--
-- 참여: 가입 방식(누구나 / 승인 후 / 초대로만 / 가입 중단) · 가입 질문 · 가입 신청 · 차단 · 초대 링크
-- 쓰기는 모두 아래 함수로만 (테이블에 직접 쓰기 권한 없음)
-- ─────────────────────────────────────────────────────────────────────────────

create function private.stack_permission_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['manage_info', 'edit_screen', 'manage_joins', 'manage_members', 'manage_classes'];
$$;

-- ── 참여 설정 ─────────────────────────────────────────────────────────────
alter table public.stacks add column join_mode text not null default 'open'
  check (join_mode in ('open', 'approval', 'invite', 'closed'));
alter table public.stacks add column join_question text
  check (join_question is null or (char_length(join_question) between 1 and 200 and join_question !~ '[[:cntrl:]]'));
grant select (join_mode, join_question) on public.stacks to anon, authenticated;

-- ── 클래스 ────────────────────────────────────────────────────────────────
create table public.stack_classes (
  id          uuid primary key default gen_random_uuid(),
  stack_id    uuid not null references public.stacks (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 24 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  color       text not null default '#9AA3B2' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  -- 클수록 위 (높은 클래스)
  position    integer not null check (position between 1 and 1000),
  permissions text[] not null default '{}'
              check (permissions <@ array['manage_info', 'edit_screen', 'manage_joins', 'manage_members', 'manage_classes']::text[]),
  -- 멤버 목록에서 따로 묶어 보이기
  hoist       boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (stack_id, id)
);
create unique index stack_classes_name on public.stack_classes (stack_id, lower(name));
create index stack_classes_stack on public.stack_classes (stack_id, position desc);

grant select on public.stack_classes to anon, authenticated;
create policy "클래스: 누구나 보기" on public.stack_classes for select to anon, authenticated using (true);

create table public.stack_member_classes (
  stack_id uuid not null,
  user_id  uuid not null,
  class_id uuid not null,
  primary key (stack_id, user_id, class_id),
  foreign key (stack_id, user_id) references public.stack_members (stack_id, user_id) on delete cascade,
  foreign key (stack_id, class_id) references public.stack_classes (stack_id, id) on delete cascade
);
create index stack_member_classes_class on public.stack_member_classes (class_id);

grant select on public.stack_member_classes to authenticated;
create policy "클래스 소속: 내 것 보기" on public.stack_member_classes for select to authenticated
  using (user_id = (select auth.uid()));

-- ── 가입 신청 · 차단 · 초대 ───────────────────────────────────────────────
create table public.stack_join_requests (
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  answer     text check (answer is null or char_length(answer) <= 300),
  created_at timestamptz not null default now(),
  primary key (stack_id, user_id)
);
grant select on public.stack_join_requests to authenticated;
create policy "가입 신청: 내 것 보기" on public.stack_join_requests for select to authenticated
  using (user_id = (select auth.uid()));

create table public.stack_bans (
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  reason     text check (reason is null or char_length(reason) <= 200),
  banned_by  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (stack_id, user_id)
);
-- 목록은 함수로만 (정책 없음 = 아무도 직접 못 봄)

create table public.stack_invites (
  code       text primary key check (code ~ '^[A-Za-z0-9]{8}$'),
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz,
  max_uses   integer check (max_uses is null or max_uses between 1 and 10000),
  uses       integer not null default 0,
  revoked    boolean not null default false,
  created_at timestamptz not null default now()
);
create index stack_invites_stack on public.stack_invites (stack_id, created_at desc);

-- ── 권한 계산 ─────────────────────────────────────────────────────────────
-- 위계: 소유자 1000002 · 운영진 1000001 · 멤버는 가진 클래스 중 가장 높은 position (없으면 0) · 멤버 아님 null
create function private.stack_rank(p_stack uuid, p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case m.role
           when 'owner' then 1000002
           when 'admin' then 1000001
           else coalesce((select max(c.position)
                            from public.stack_member_classes mc
                            join public.stack_classes c on c.id = mc.class_id
                           where mc.stack_id = p_stack and mc.user_id = p_user), 0)
         end
    from public.stack_members m
   where m.stack_id = p_stack and m.user_id = p_user;
$$;

-- 이 사람의 권한 (계정 · Stack 상태 반영)
create function private.stack_permissions_of(p_stack uuid, p_user uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  if p_user is null then
    return '{}';
  end if;
  if not exists (select 1 from public.profiles where id = p_user and deletion_scheduled_for is null and agreed_at is not null) then
    return '{}';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    return '{}';
  end if;
  select role into v_role from public.stack_members where stack_id = p_stack and user_id = p_user;
  if v_role is null then
    return '{}';
  end if;
  if v_role in ('owner', 'admin') then
    return private.stack_permission_keys();
  end if;
  return coalesce((select array_agg(distinct p order by p)
                     from public.stack_member_classes mc
                     join public.stack_classes c on c.id = mc.class_id
                     cross join unnest(c.permissions) p
                    where mc.stack_id = p_stack and mc.user_id = p_user), '{}');
end;
$$;

create function public.has_stack_permission(p_stack uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_perm = any (private.stack_permissions_of(p_stack, (select auth.uid())));
$$;

revoke all on function public.has_stack_permission(uuid, text) from public, anon;
grant execute on function public.has_stack_permission(uuid, text) to authenticated;

-- 첫 화면(위젯) 편집 = edit_screen 권한 (위젯 · 사진 정책이 이 함수를 씀)
create or replace function public.can_edit_stack(p_stack uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_stack_permission(p_stack, 'edit_screen');
$$;

create policy "초대: 참여 관리 권한" on public.stack_invites for select to authenticated
  using (public.has_stack_permission(stack_id, 'manage_joins'));
grant select on public.stack_invites to authenticated;

-- 기본 정보 수정 = manage_info 권한
create or replace function public.update_stack(p_slug text, p_new_slug text, p_name text, p_logo_path text, p_logo_color text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_stack public.stacks;
  v_slug  text := lower(btrim(coalesce(p_new_slug, '')));
  v_name  text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_color text := upper(coalesce(p_logo_color, ''));
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  select * into v_stack from public.stacks where slug = lower(p_slug);
  if v_stack.id is null then
    raise exception 'stack_not_found' using errcode = 'P0002';
  end if;
  if v_stack.deletion_scheduled_for is not null then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not public.has_stack_permission(v_stack.id, 'manage_info') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_color !~ '^#[0-9A-F]{6}$' then
    raise exception 'invalid_color' using errcode = 'P0001';
  end if;
  if v_slug <> v_stack.slug then
    if v_slug !~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$' or v_slug ~ '--' then
      raise exception 'invalid_slug' using errcode = 'P0001';
    end if;
    if private.is_reserved_stack_slug(v_slug) then
      raise exception 'slug_reserved' using errcode = 'P0001';
    end if;
  end if;
  if p_logo_path is not null and p_logo_path is distinct from v_stack.logo_path then
    if p_logo_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(webp|jpg)$')
       or not exists (select 1 from storage.objects
                       where bucket_id = 'stack-logos' and name = p_logo_path and owner_id = v_uid::text) then
      raise exception 'invalid_logo' using errcode = 'P0001';
    end if;
  end if;

  begin
    update public.stacks
       set slug = v_slug, name = v_name, logo_path = p_logo_path, logo_color = v_color
     where id = v_stack.id;
  exception when unique_violation then
    raise exception 'slug_taken' using errcode = 'P0001';
  end;

  if v_stack.logo_path is not null and v_stack.logo_path is distinct from p_logo_path then
    perform private.enqueue_storage_deletion('stack-logos', array[v_stack.logo_path]);
  end if;
  return v_slug;
end;
$$;

-- ── 내 상태 (헤더 가입 버튼 · 설정 접근) ───────────────────────────────────
create function public.my_stack_status(p_stack uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'role',        (select role from public.stack_members where stack_id = p_stack and user_id = (select auth.uid())),
    'permissions', to_jsonb(private.stack_permissions_of(p_stack, (select auth.uid()))),
    'rank',        private.stack_rank(p_stack, (select auth.uid())),
    'requested',   exists (select 1 from public.stack_join_requests where stack_id = p_stack and user_id = (select auth.uid())),
    'banned',      exists (select 1 from public.stack_bans where stack_id = p_stack and user_id = (select auth.uid()))
  ) end;
$$;

-- ── 가입 · 나가기 ─────────────────────────────────────────────────────────
create function public.join_stack(p_stack uuid, p_answer text default null, p_invite text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_stack  public.stacks;
  v_answer text;
  v_code   text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  select * into v_stack from public.stacks where id = p_stack;
  if v_stack.id is null then
    raise exception 'stack_not_found' using errcode = 'P0002';
  end if;
  if v_stack.deletion_scheduled_for is not null then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stack_members where stack_id = p_stack and user_id = v_uid) then
    return 'member';
  end if;
  if exists (select 1 from public.stack_bans where stack_id = p_stack and user_id = v_uid) then
    raise exception 'banned' using errcode = 'P0001';
  end if;
  if v_stack.join_mode = 'closed' then
    raise exception 'join_closed' using errcode = 'P0001';
  end if;
  if (select count(*) from public.stack_members where user_id = v_uid) >= 500 then
    raise exception 'join_limit' using errcode = 'P0001';
  end if;

  -- 초대 링크: 승인 없이 바로
  if p_invite is not null then
    update public.stack_invites
       set uses = uses + 1
     where code = p_invite and stack_id = p_stack and not revoked
       and (expires_at is null or expires_at > now())
       and (max_uses is null or uses < max_uses)
    returning code into v_code;
    if v_code is null then
      raise exception 'invite_invalid' using errcode = 'P0001';
    end if;
    insert into public.stack_members (stack_id, user_id, role) values (p_stack, v_uid, 'member');
    delete from public.stack_join_requests where stack_id = p_stack and user_id = v_uid;
    return 'joined';
  end if;

  if v_stack.join_mode = 'invite' then
    raise exception 'invite_only' using errcode = 'P0001';
  end if;

  if v_stack.join_mode = 'approval' then
    v_answer := nullif(btrim(regexp_replace(coalesce(p_answer, ''), '[[:cntrl:]]+', ' ', 'g')), '');
    if v_answer is not null and char_length(v_answer) > 300 then
      raise exception 'invalid_answer' using errcode = 'P0001';
    end if;
    if v_stack.join_question is not null and v_answer is null then
      raise exception 'answer_required' using errcode = 'P0001';
    end if;
    insert into public.stack_join_requests (stack_id, user_id, answer) values (p_stack, v_uid, v_answer)
    on conflict (stack_id, user_id) do update set answer = excluded.answer, created_at = now();
    return 'requested';
  end if;

  insert into public.stack_members (stack_id, user_id, role) values (p_stack, v_uid, 'member');
  return 'joined';
end;
$$;

create function public.cancel_join_request(p_stack uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.stack_join_requests where stack_id = p_stack and user_id = (select auth.uid());
$$;

create function public.leave_stack(p_stack uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select role into v_role from public.stack_members where stack_id = p_stack and user_id = v_uid;
  if v_role is null then
    return;
  end if;
  if v_role = 'owner' then
    raise exception 'owner_cannot_leave' using errcode = 'P0001';
  end if;
  delete from public.stack_members where stack_id = p_stack and user_id = v_uid;
end;
$$;

-- ── 참여 관리 ─────────────────────────────────────────────────────────────
create function public.update_join_settings(p_stack uuid, p_mode text, p_question text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')), '');
begin
  if not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_mode not in ('open', 'approval', 'invite', 'closed') then
    raise exception 'invalid_mode' using errcode = 'P0001';
  end if;
  if v_q is not null and (char_length(v_q) > 200 or v_q ~ '[[:cntrl:]]') then
    raise exception 'invalid_question' using errcode = 'P0001';
  end if;
  update public.stacks set join_mode = p_mode, join_question = v_q where id = p_stack;
end;
$$;

create function public.review_join_request(p_stack uuid, p_user uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stack_join_requests where stack_id = p_stack and user_id = p_user) then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  delete from public.stack_join_requests where stack_id = p_stack and user_id = p_user;
  if p_approve and not exists (select 1 from public.stack_bans where stack_id = p_stack and user_id = p_user) then
    insert into public.stack_members (stack_id, user_id, role) values (p_stack, p_user, 'member') on conflict do nothing;
  end if;
end;
$$;

-- 초대 링크 만들기 → 코드 (영문·숫자 8자)
create function public.create_stack_invite(p_stack uuid, p_expires_hours integer default null, p_max_uses integer default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  v_code  text;
  v_bytes bytea;
begin
  if not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_expires_hours is not null and p_expires_hours not between 1 and 720 then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  if p_max_uses is not null and p_max_uses not between 1 and 10000 then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  if (select count(*) from public.stack_invites
       where stack_id = p_stack and not revoked and (expires_at is null or expires_at > now())) >= 50 then
    raise exception 'invite_limit' using errcode = 'P0001';
  end if;
  loop
    v_bytes := extensions.gen_random_bytes(8);
    select string_agg(substr(v_alpha, (get_byte(v_bytes, i) % length(v_alpha)) + 1, 1), '')
      into v_code from generate_series(0, 7) i;
    exit when not exists (select 1 from public.stack_invites where code = v_code);
  end loop;
  insert into public.stack_invites (code, stack_id, created_by, expires_at, max_uses)
  values (v_code, p_stack, (select auth.uid()),
          case when p_expires_hours is null then null else now() + make_interval(hours => p_expires_hours) end,
          p_max_uses);
  return v_code;
end;
$$;

create function public.revoke_stack_invite(p_stack uuid, p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.stack_invites set revoked = true where stack_id = p_stack and code = p_code;
end;
$$;

-- 초대 링크로 들어온 화면: Stack 미리보기 + 쓸 수 있는지 (로그인 안 해도)
create function public.get_stack_invite(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stack_id', s.id, 'slug', s.slug, 'name', s.name, 'logo_path', s.logo_path, 'logo_color', s.logo_color,
    'status', case
      when s.deletion_scheduled_for is not null or s.join_mode = 'closed' then 'closed'
      when i.revoked then 'revoked'
      when i.expires_at is not null and i.expires_at <= now() then 'expired'
      when i.max_uses is not null and i.uses >= i.max_uses then 'used_up'
      else 'ok' end)
    from public.stack_invites i
    join public.stacks s on s.id = i.stack_id
   where i.code = p_code and p_code ~ '^[A-Za-z0-9]{8}$';
$$;

-- ── 멤버 관리 ─────────────────────────────────────────────────────────────
-- 내보내기 (+ 차단). 위계: 소유자 X, 운영진은 소유자만, 그 밖에는 나보다 낮은 멤버만
create function public.kick_member(p_stack uuid, p_user uuid, p_ban boolean default false, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_target text;
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
begin
  if not public.has_stack_permission(p_stack, 'manage_members') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select role into v_target from public.stack_members where stack_id = p_stack and user_id = p_user;
  if v_target is null then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if p_user = v_uid or v_target = 'owner' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if private.stack_rank(p_stack, v_uid) <= private.stack_rank(p_stack, p_user) then
    raise exception 'rank_too_low' using errcode = '42501';
  end if;
  if v_reason is not null and (char_length(v_reason) > 200 or v_reason ~ '[[:cntrl:]]') then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;
  delete from public.stack_members where stack_id = p_stack and user_id = p_user;
  delete from public.stack_join_requests where stack_id = p_stack and user_id = p_user;
  if p_ban then
    insert into public.stack_bans (stack_id, user_id, reason, banned_by) values (p_stack, p_user, v_reason, v_uid)
    on conflict (stack_id, user_id) do update set reason = excluded.reason, banned_by = excluded.banned_by, created_at = now();
  end if;
end;
$$;

-- 멤버가 아닌 사람 차단 (가입 신청 거절하며 차단 등)
create function public.ban_user(p_stack uuid, p_user uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
begin
  if exists (select 1 from public.stack_members where stack_id = p_stack and user_id = p_user) then
    perform public.kick_member(p_stack, p_user, true, p_reason);
    return;
  end if;
  if not public.has_stack_permission(p_stack, 'manage_members') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_reason is not null and (char_length(v_reason) > 200 or v_reason ~ '[[:cntrl:]]') then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;
  delete from public.stack_join_requests where stack_id = p_stack and user_id = p_user;
  insert into public.stack_bans (stack_id, user_id, reason, banned_by) values (p_stack, p_user, v_reason, (select auth.uid()))
  on conflict (stack_id, user_id) do update set reason = excluded.reason, banned_by = excluded.banned_by, created_at = now();
end;
$$;

create function public.unban_user(p_stack uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_stack_permission(p_stack, 'manage_members') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.stack_bans where stack_id = p_stack and user_id = p_user;
end;
$$;

-- 운영진 지정 · 해제 (소유자만)
create function public.set_member_admin(p_stack uuid, p_user uuid, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not public.is_account_active()
     or coalesce(private.stack_role(p_stack, v_uid), '') <> 'owner'
     or exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.stack_members
     set role = case when p_admin then 'admin' else 'member' end
   where stack_id = p_stack and user_id = p_user and role <> 'owner';
  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- 멤버의 클래스 정하기 (한 번에). 운영진이 아니면: 나보다 낮은 멤버(또는 나)에게, 내 최고 클래스보다 낮은 클래스만 넣고 뺄 수 있음
create function public.set_member_classes(p_stack uuid, p_user uuid, p_class_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_ids    uuid[] := coalesce(p_class_ids, '{}');
  v_top    integer;
  v_admin  boolean;
  v_now    uuid[];
begin
  if not public.has_stack_permission(p_stack, 'manage_classes') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = p_user) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.stack_classes where stack_id = p_stack and id = any (v_ids)) <> cardinality(array(select distinct unnest(v_ids))) then
    raise exception 'invalid_class' using errcode = 'P0001';
  end if;
  v_now := array(select class_id from public.stack_member_classes where stack_id = p_stack and user_id = p_user);
  v_admin := coalesce(private.stack_role(p_stack, v_uid), '') in ('owner', 'admin');
  if not v_admin then
    v_top := private.stack_rank(p_stack, v_uid);
    if p_user <> v_uid and private.stack_rank(p_stack, p_user) >= v_top then
      raise exception 'rank_too_low' using errcode = '42501';
    end if;
    -- 넣거나 빼는 클래스는 모두 내 최고 클래스보다 낮아야
    if exists (
      select 1 from public.stack_classes c
       where c.stack_id = p_stack
         and ((c.id = any (v_ids)) <> (c.id = any (v_now)))
         and c.position >= v_top
    ) then
      raise exception 'rank_too_low' using errcode = '42501';
    end if;
  end if;
  delete from public.stack_member_classes where stack_id = p_stack and user_id = p_user and class_id <> all (v_ids);
  insert into public.stack_member_classes (stack_id, user_id, class_id)
  select p_stack, p_user, x from unnest(v_ids) x
  on conflict do nothing;
end;
$$;

-- 클래스 목록 저장 (한 번에): [{id, name, color, permissions, hoist}] 위 → 아래 순서
--   운영진이 아니면: 내 최고 클래스 이상(보호 클래스)은 그대로 맨 위에 같은 순서 · 같은 내용이어야 하고,
--   그 아래 클래스에는 내가 가진 권한만 줄 수 있음
create function public.save_stack_classes(p_stack uuid, p_classes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_n         integer;
  v_admin     boolean;
  v_top       integer;
  v_perms     text[];
  v_protected uuid[];
  v_el        jsonb;
  v_i         integer := 0;
  v_id        uuid;
  v_name      text;
  v_color     text;
  v_cperms    text[];
  v_hoist     boolean;
  v_old       public.stack_classes;
begin
  if not public.has_stack_permission(p_stack, 'manage_classes') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_classes) is distinct from 'array' then
    raise exception 'invalid_class' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(p_classes);
  if v_n > 30 then
    raise exception 'class_limit' using errcode = 'P0001';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_classes) e) <> v_n
     or (select count(distinct lower(btrim(e ->> 'name'))) from jsonb_array_elements(p_classes) e) <> v_n then
    raise exception 'duplicate_class' using errcode = 'P0001';
  end if;

  v_admin := coalesce(private.stack_role(p_stack, v_uid), '') in ('owner', 'admin');
  if not v_admin then
    v_top := private.stack_rank(p_stack, v_uid);
    v_perms := private.stack_permissions_of(p_stack, v_uid);
    v_protected := array(select id from public.stack_classes where stack_id = p_stack and position >= v_top order by position desc);
  end if;

  for v_el in select value from jsonb_array_elements(p_classes) loop
    v_i := v_i + 1;
    v_id := (v_el ->> 'id')::uuid;
    v_name := btrim(coalesce(v_el ->> 'name', ''));
    v_color := upper(coalesce(v_el ->> 'color', ''));
    if jsonb_typeof(v_el -> 'permissions') is distinct from 'array' then
      raise exception 'invalid_class' using errcode = 'P0001';
    end if;
    v_cperms := array(select distinct x from jsonb_array_elements_text(v_el -> 'permissions') x order by x);
    v_hoist := coalesce((v_el ->> 'hoist')::boolean, false);
    if char_length(v_name) not between 1 and 24 or v_name ~ '[[:cntrl:]]' or v_color !~ '^#[0-9A-F]{6}$'
       or not (v_cperms <@ private.stack_permission_keys()) then
      raise exception 'invalid_class' using errcode = 'P0001';
    end if;
    if not v_admin then
      if v_i <= cardinality(v_protected) then
        -- 보호 클래스: 같은 자리 · 같은 내용
        select * into v_old from public.stack_classes where id = v_protected[v_i];
        if v_id <> v_old.id or v_name <> v_old.name or v_color <> upper(v_old.color)
           or v_cperms <> array(select distinct x from unnest(v_old.permissions) x order by x) or v_hoist <> v_old.hoist then
          raise exception 'rank_too_low' using errcode = '42501';
        end if;
      elsif not (v_cperms <@ v_perms) then
        raise exception 'permission_too_high' using errcode = '42501';
      end if;
    end if;
  end loop;

  -- 목록에 없는 클래스 지우기 (운영진이 아니면 보호 클래스는 위에서 이미 확인됨)
  delete from public.stack_classes
   where stack_id = p_stack
     and id not in (select (e ->> 'id')::uuid from jsonb_array_elements(p_classes) e);

  -- 이름 바꾸기 · 자리 바꾸기 중 이름이 잠깐 겹치지 않게 임시 이름으로
  update public.stack_classes set name = '~' || left(id::text, 23)
   where stack_id = p_stack and id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_classes) e);

  v_i := 0;
  for v_el in select value from jsonb_array_elements(p_classes) loop
    v_i := v_i + 1;
    insert into public.stack_classes as c (id, stack_id, name, color, position, permissions, hoist)
    values (
      (v_el ->> 'id')::uuid, p_stack, btrim(v_el ->> 'name'), upper(v_el ->> 'color'), v_n - v_i + 1,
      array(select distinct x from jsonb_array_elements_text(v_el -> 'permissions') x order by x),
      coalesce((v_el ->> 'hoist')::boolean, false)
    )
    on conflict (id) do update
       set name = excluded.name, color = excluded.color, position = excluded.position,
           permissions = excluded.permissions, hoist = excluded.hoist
     where c.stack_id = p_stack;
  end loop;
end;
$$;

-- ── 목록 ──────────────────────────────────────────────────────────────────
-- 멤버 목록: 이 Stack 멤버라면 누구나 (관리 화면 · 이후 멤버 위젯)
create function public.list_stack_members(p_stack uuid, p_query text default null, p_class uuid default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_q   text := nullif(btrim(coalesce(p_query, '')), '');
begin
  if v_uid is null or not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = v_uid) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_q is not null then
    v_q := '%' || replace(replace(replace(left(v_q, 40), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return (
    with base as (
      select m.user_id, m.role, m.joined_at, p.handle, p.display_name, p.avatar_path, p.avatar_url,
             coalesce(array(select mc.class_id from public.stack_member_classes mc
                              join public.stack_classes c on c.id = mc.class_id
                             where mc.stack_id = p_stack and mc.user_id = m.user_id
                             order by c.position desc), '{}') as classes,
             private.stack_rank(p_stack, m.user_id) as rank
        from public.stack_members m
        join public.profiles p on p.id = m.user_id
       where m.stack_id = p_stack
         and (v_q is null or p.display_name ilike v_q escape '\' or p.handle ilike v_q escape '\')
         and (p_class is null or exists (select 1 from public.stack_member_classes x where x.stack_id = p_stack and x.user_id = m.user_id and x.class_id = p_class))
    )
    select jsonb_build_object(
      'total', (select count(*) from base),
      'items', coalesce((select jsonb_agg(to_jsonb(b) - 'rank' order by b.rank desc, b.joined_at)
                           from (select * from base order by rank desc, joined_at limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) b), '[]'::jsonb)
    )
  );
end;
$$;

create function public.list_join_requests(p_stack uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', r.user_id, 'answer', r.answer, 'created_at', r.created_at,
             'handle', p.handle, 'display_name', p.display_name, 'avatar_path', p.avatar_path, 'avatar_url', p.avatar_url)
           order by r.created_at)
      from public.stack_join_requests r
      join public.profiles p on p.id = r.user_id
     where r.stack_id = p_stack), '[]'::jsonb);
end;
$$;

create function public.list_stack_bans(p_stack uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_stack_permission(p_stack, 'manage_members') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', b.user_id, 'reason', b.reason, 'created_at', b.created_at,
             'handle', p.handle, 'display_name', p.display_name, 'avatar_path', p.avatar_path, 'avatar_url', p.avatar_url,
             'banned_by_name', bp.display_name)
           order by b.created_at desc)
      from public.stack_bans b
      join public.profiles p on p.id = b.user_id
      left join public.profiles bp on bp.id = b.banned_by
     where b.stack_id = p_stack), '[]'::jsonb);
end;
$$;

-- ── 권한 부여 ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.my_stack_status(uuid)', 'public.join_stack(uuid, text, text)', 'public.cancel_join_request(uuid)', 'public.leave_stack(uuid)',
    'public.update_join_settings(uuid, text, text)', 'public.review_join_request(uuid, uuid, boolean)',
    'public.create_stack_invite(uuid, integer, integer)', 'public.revoke_stack_invite(uuid, text)',
    'public.kick_member(uuid, uuid, boolean, text)', 'public.ban_user(uuid, uuid, text)', 'public.unban_user(uuid, uuid)',
    'public.set_member_admin(uuid, uuid, boolean)', 'public.set_member_classes(uuid, uuid, uuid[])',
    'public.save_stack_classes(uuid, jsonb)', 'public.list_stack_members(uuid, text, uuid, integer, integer)',
    'public.list_join_requests(uuid)', 'public.list_stack_bans(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

revoke all on function public.get_stack_invite(text) from public;
grant execute on function public.get_stack_invite(text) to anon, authenticated;

-- 다른 운영진 화면에도 바로: 클래스 · 신청 변경은 Stack 정보 변경 알림으로
alter publication supabase_realtime add table public.stack_classes;
