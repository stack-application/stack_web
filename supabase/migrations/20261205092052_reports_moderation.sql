-- ─────────────────────────────────────────────────────────────────────────────
-- 신고 · 가리기(임시 조치) · 사이트 운영자 · 이용 제한
--
--   · 신고(reports): 글 · 댓글 · Stack. 신고할 때의 내용(snapshot)을 함께 남김 (고쳐지거나 지워져도 무엇을 신고했는지 보임)
--     같은 사람이 같은 대상을 처리 전에 두 번 신고할 수 없음 · 하루 30건까지
--     처리: 글 · 댓글 신고는 그 Stack 의 게시판 관리 권한 · 사이트 운영자, Stack 신고는 사이트 운영자만
--   · 가리기: 글은 작성자 · 운영진 · 사이트 운영자만 보임 (읽기 정책). 댓글은 내용을 따로 보관하고 비워 둠 → 되돌리면 복원
--   · 사이트 운영자: private.site_admins (목록은 DB 에서만 넣고 뺌)
--   · 이용 제한: private.user_suspensions — 기간 동안 is_account_active() 가 거짓 → 모든 쓰기가 막힘
--   · 새 신고는 처리할 사람에게 알림(kind 'report')
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 사이트 운영자 ─────────────────────────────────────────────────────────
create table private.site_admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.site_admins enable row level security;

create function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.site_admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to anon, authenticated;

-- ── 이용 제한 ─────────────────────────────────────────────────────────────
create table private.user_suspensions (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  until      timestamptz not null,
  reason     text not null default '' check (char_length(reason) <= 300),
  by_user    uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table private.user_suspensions enable row level security;

-- 정상 계정 = 동의함 · 탈퇴 대기 아님 · 이용 제한 중 아님 (모든 쓰기 정책 · 함수가 이걸 씀)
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
  ) and not exists (
    select 1 from private.user_suspensions where user_id = (select auth.uid()) and until > now()
  );
$$;

-- 내 이용 제한 (화면 안내용)
create function public.my_suspension()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('until', until, 'reason', reason)
    from private.user_suspensions
   where user_id = (select auth.uid()) and until > now();
$$;
revoke all on function public.my_suspension() from public, anon;
grant execute on function public.my_suspension() to authenticated;

-- ── 가리기 ────────────────────────────────────────────────────────────────
alter table public.stack_posts add column hidden_at timestamptz;
alter table public.stack_comments add column hidden boolean not null default false;

-- 가린 글: 작성자 · 게시판 관리 권한 · 사이트 운영자만 (댓글 정책은 글이 보이는지를 따르므로 함께 가려짐)
drop policy "글: 읽을 수 있는 게시판의 글만" on public.stack_posts;
create policy "글: 읽을 수 있는 게시판의 글만 (가린 글은 작성자 · 운영진만)" on public.stack_posts for select to anon, authenticated
  using (
    public.can_read_board(board_id)
    and (hidden_at is null
         or author_id = (select auth.uid())
         or public.has_stack_permission(stack_id, 'manage_boards')
         or public.is_site_admin())
  );

-- 가린 댓글의 원래 내용 (되돌릴 때 복원)
create table private.hidden_comments (
  comment_id uuid primary key references public.stack_comments (id) on delete cascade,
  content    jsonb not null,
  excerpt    text not null,
  has_image  boolean not null,
  hidden_by  uuid references public.profiles (id) on delete set null,
  hidden_at  timestamptz not null default now()
);
alter table private.hidden_comments enable row level security;

-- 가린 댓글은 작성자도 고칠 수 없음 (되돌리기만 내용을 바꿈)
create function private.guard_hidden_comment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.hidden and new.hidden and (new.content is distinct from old.content or new.excerpt is distinct from old.excerpt) then
    raise exception 'comment_hidden' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_hidden_comment() from public, anon, authenticated;
create trigger stack_comments_guard_hidden before update on public.stack_comments
  for each row execute function private.guard_hidden_comment();

-- ── 신고 ──────────────────────────────────────────────────────────────────
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type text not null check (target_type in ('post', 'comment', 'stack')),
  target_id   uuid not null,
  stack_id    uuid not null references public.stacks (id) on delete cascade,
  reason      text not null check (reason in ('spam', 'abuse', 'sexual', 'violence', 'illegal', 'copyright', 'privacy', 'other')),
  detail      text not null default '' check (char_length(detail) <= 1000),
  snapshot    jsonb not null default '{}'::jsonb check (octet_length(snapshot::text) <= 4096),
  status      text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  action      text check (action in ('hidden', 'unhidden', 'deleted', 'none', 'suspended', 'stack_deletion')),
  handled_by  uuid references public.profiles (id) on delete set null,
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index reports_once on public.reports (reporter_id, target_type, target_id) where status = 'open';
create index reports_stack on public.reports (stack_id, status, created_at desc);
create index reports_status on public.reports (status, created_at desc);
create index reports_target on public.reports (target_type, target_id);
create index reports_reporter on public.reports (reporter_id, created_at desc);

-- 내가 한 신고만 (처리 상태 확인용). 목록 · 처리는 함수로만
grant select (id, target_type, target_id, reason, status, created_at) on public.reports to authenticated;
create policy "신고: 내가 한 것만" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));

-- 신고 사유 이름 (알림 문구)
create function private.report_reason_label(p_reason text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_reason
    when 'spam' then '스팸 · 광고'
    when 'abuse' then '욕설 · 괴롭힘'
    when 'sexual' then '음란 · 선정적'
    when 'violence' then '폭력 · 위험'
    when 'illegal' then '불법 정보'
    when 'copyright' then '저작권 침해'
    when 'privacy' then '개인정보 노출'
    else '기타'
  end;
$$;
revoke all on function private.report_reason_label(text) from public, anon, authenticated;

-- 신고하기 (글 · 댓글 · Stack)
create function public.report_content(p_type text, p_target uuid, p_reason text, p_detail text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_stack  uuid;
  v_snap   jsonb;
  v_detail text := left(btrim(regexp_replace(coalesce(p_detail, ''), '[\x00-\x09\x0B-\x1F\x7F]', '', 'g')), 1000);
  v_post   public.stack_posts;
  v_c      public.stack_comments;
  v_s      public.stacks;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('spam', 'abuse', 'sexual', 'violence', 'illegal', 'copyright', 'privacy', 'other') then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 30 then
    raise exception 'report_limit' using errcode = 'P0001';
  end if;

  if p_type = 'post' then
    select * into v_post from public.stack_posts where id = p_target;
    if v_post.id is null or not public.can_read_board(v_post.board_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    v_stack := v_post.stack_id;
    v_snap := jsonb_build_object('title', v_post.title, 'excerpt', left(v_post.excerpt, 300), 'author_id', v_post.author_id,
                                 'author_name', (select display_name from public.profiles where id = v_post.author_id), 'post_id', v_post.id);
  elsif p_type = 'comment' then
    select * into v_c from public.stack_comments where id = p_target;
    if v_c.id is null or v_c.deleted
       or not exists (select 1 from public.stack_posts p where p.id = v_c.post_id and public.can_read_board(p.board_id)) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    v_stack := v_c.stack_id;
    v_snap := jsonb_build_object('excerpt', left(v_c.excerpt, 300), 'author_id', v_c.author_id,
                                 'author_name', (select display_name from public.profiles where id = v_c.author_id), 'post_id', v_c.post_id,
                                 'title', (select title from public.stack_posts where id = v_c.post_id));
  elsif p_type = 'stack' then
    select * into v_s from public.stacks where id = p_target;
    if v_s.id is null or v_s.deletion_scheduled_for is not null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    v_stack := v_s.id;
    v_snap := jsonb_build_object('title', v_s.name, 'excerpt', coalesce(v_s.description, ''), 'author_id', v_s.owner_id,
                                 'author_name', (select display_name from public.profiles where id = v_s.owner_id));
  else
    raise exception 'invalid_type' using errcode = 'P0001';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, stack_id, reason, detail, snapshot)
  values (v_uid, p_type, p_target, v_stack, p_reason, v_detail, v_snap)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;
end;
$$;
revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

-- 대상의 지금 상태 (있음 · 가림 · 지움)
create function private.report_target_state(p_type text, p_target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'post' then coalesce((select jsonb_build_object('exists', true, 'hidden', p.hidden_at is not null) from public.stack_posts p where p.id = p_target),
                              '{"exists": false}'::jsonb)
    when 'comment' then coalesce((select jsonb_build_object('exists', not c.deleted, 'hidden', c.hidden) from public.stack_comments c where c.id = p_target),
                                 '{"exists": false}'::jsonb)
    else coalesce((select jsonb_build_object('exists', s.deletion_scheduled_for is null, 'deletion', s.deletion_scheduled_for) from public.stacks s where s.id = p_target),
                  '{"exists": false}'::jsonb)
  end;
$$;
revoke all on function private.report_target_state(text, uuid) from public, anon, authenticated;

-- 신고 목록 (대상별로 묶어서). p_stack 이 없으면 전체(사이트 운영자만), 있으면 그 Stack 의 글 · 댓글 신고(게시판 관리 권한)
create function public.list_reports(p_stack uuid default null, p_status text default 'open', p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_stack is null then
    if not public.is_site_admin() then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  elsif not (public.has_stack_permission(p_stack, 'manage_boards') or public.is_site_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('open', 'resolved', 'dismissed') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(g.item order by g.last desc)
      from (
        select max(r.created_at) as last,
               jsonb_build_object(
                 'target_type', r.target_type,
                 'target_id', r.target_id,
                 'stack', jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name),
                 'count', count(*),
                 'last', max(r.created_at),
                 'reasons', jsonb_agg(distinct r.reason),
                 'items', jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'detail', r.detail, 'created_at', r.created_at,
                                                       'reporter', coalesce(p.display_name, '(탈퇴한 사용자)')) order by r.created_at desc),
                 'snapshot', (array_agg(r.snapshot order by r.created_at desc))[1],
                 'action', (array_agg(r.action order by r.handled_at desc nulls last))[1],
                 'handled_at', max(r.handled_at),
                 'state', private.report_target_state(r.target_type, r.target_id)
               ) as item
          from public.reports r
          join public.stacks s on s.id = r.stack_id
          left join public.profiles p on p.id = r.reporter_id
         where r.status = p_status
           and (p_stack is null or (r.stack_id = p_stack and r.target_type in ('post', 'comment')))
         group by r.target_type, r.target_id, s.id
         order by max(r.created_at) desc
         limit least(greatest(coalesce(p_limit, 50), 1), 100)
        offset greatest(coalesce(p_offset, 0), 0)
      ) g
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.list_reports(uuid, text, integer, integer) from public, anon;
grant execute on function public.list_reports(uuid, text, integer, integer) to authenticated;

-- 처리할 수 있는지: 글 · 댓글은 그 Stack 의 게시판 관리 권한 또는 사이트 운영자, Stack 은 사이트 운영자만
create function private.can_moderate(p_type text, p_stack uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_account_active()
     and (public.is_site_admin() or (p_type in ('post', 'comment') and public.has_stack_permission(p_stack, 'manage_boards')));
$$;
revoke all on function private.can_moderate(text, uuid) from public, anon, authenticated;

-- 처리 표시: 그 대상의 열린 신고를 모두 닫음
create function private.close_reports(p_type text, p_target uuid, p_status text, p_action text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.reports
     set status = p_status, action = p_action, handled_by = (select auth.uid()), handled_at = now()
   where target_type = p_type and target_id = p_target and status = 'open';
$$;
revoke all on function private.close_reports(text, uuid, text, text) from public, anon, authenticated;

-- 가리기 · 되돌리기 · 지우기 (Stack 은 지우기 = 3일 뒤 삭제 예약)
create function public.moderate(p_type text, p_target uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.stack_posts;
  v_c    public.stack_comments;
  v_s    public.stacks;
  v_h    private.hidden_comments;
begin
  if p_action not in ('hide', 'unhide', 'delete') then
    raise exception 'invalid_action' using errcode = 'P0001';
  end if;

  if p_type = 'post' then
    select * into v_post from public.stack_posts where id = p_target;
    if v_post.id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not private.can_moderate('post', v_post.stack_id) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_action = 'delete' then
      delete from public.stack_posts where id = p_target;
    else
      update public.stack_posts set hidden_at = case when p_action = 'hide' then now() end where id = p_target;
    end if;

  elsif p_type = 'comment' then
    select * into v_c from public.stack_comments where id = p_target;
    if v_c.id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not private.can_moderate('comment', v_c.stack_id) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_action = 'hide' and not v_c.hidden and not v_c.deleted then
      insert into private.hidden_comments (comment_id, content, excerpt, has_image, hidden_by)
      values (v_c.id, v_c.content, v_c.excerpt, v_c.has_image, (select auth.uid()))
      on conflict (comment_id) do update set content = excluded.content, excerpt = excluded.excerpt, has_image = excluded.has_image;
      update public.stack_comments
         set hidden = true, content = '{"type":"doc","content":[]}'::jsonb, excerpt = '', has_image = false
       where id = v_c.id;
    elsif p_action = 'unhide' and v_c.hidden then
      select * into v_h from private.hidden_comments where comment_id = v_c.id;
      update public.stack_comments
         set hidden = false,
             content = coalesce(v_h.content, '{"type":"doc","content":[]}'::jsonb),
             excerpt = coalesce(v_h.excerpt, ''),
             has_image = coalesce(v_h.has_image, false)
       where id = v_c.id;
      delete from private.hidden_comments where comment_id = v_c.id;
    elsif p_action = 'delete' and not v_c.deleted then
      delete from private.hidden_comments where comment_id = v_c.id;
      if v_c.parent_id is null and v_c.reply_count > 0 then
        update public.stack_comments
           set deleted = true, hidden = false, content = '{"type":"doc","content":[]}'::jsonb, excerpt = '', has_image = false
         where id = v_c.id;
        update public.stack_posts set comment_count = greatest(comment_count - 1, 0) where id = v_c.post_id;
      else
        delete from public.stack_comments where id = v_c.id;
        if v_c.parent_id is not null then
          delete from public.stack_comments where id = v_c.parent_id and deleted and reply_count = 0;
        end if;
      end if;
    end if;

  elsif p_type = 'stack' then
    select * into v_s from public.stacks where id = p_target;
    if v_s.id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not private.can_moderate('stack', v_s.id) or p_action <> 'delete' then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    update public.stacks set deletion_scheduled_for = coalesce(deletion_scheduled_for, now() + interval '3 days') where id = v_s.id;

  else
    raise exception 'invalid_type' using errcode = 'P0001';
  end if;

  perform private.close_reports(p_type, p_target, 'resolved',
    case p_action when 'hide' then 'hidden' when 'unhide' then 'unhidden' else case when p_type = 'stack' then 'stack_deletion' else 'deleted' end end);
end;
$$;
revoke all on function public.moderate(text, uuid, text) from public, anon;
grant execute on function public.moderate(text, uuid, text) to authenticated;

-- 신고만 닫기 (조치 없이 처리 완료 · 기각)
create function public.resolve_reports(p_type text, p_target uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stack uuid;
begin
  if p_status not in ('resolved', 'dismissed') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;
  select stack_id into v_stack from public.reports where target_type = p_type and target_id = p_target limit 1;
  if v_stack is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.can_moderate(p_type, v_stack) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.close_reports(p_type, p_target, p_status, 'none');
end;
$$;
revoke all on function public.resolve_reports(text, uuid, text) from public, anon;
grant execute on function public.resolve_reports(text, uuid, text) to authenticated;

-- 이용 제한 (사이트 운영자): p_days 1~3650, 없으면 풀기. 운영자 자신 · 다른 운영자에게는 못 함
create function public.admin_suspend_user(p_user uuid, p_days integer, p_reason text default '')
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until timestamptz;
begin
  if not public.is_site_admin() or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) or exists (select 1 from private.site_admins where user_id = p_user) then
    raise exception 'cannot_suspend_admin' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_days is null or p_days <= 0 then
    delete from private.user_suspensions where user_id = p_user;
    return null;
  end if;
  if p_days > 3650 then
    raise exception 'invalid_days' using errcode = 'P0001';
  end if;
  v_until := now() + make_interval(days => p_days);
  insert into private.user_suspensions (user_id, until, reason, by_user)
  values (p_user, v_until, left(btrim(coalesce(p_reason, '')), 300), (select auth.uid()))
  on conflict (user_id) do update set until = excluded.until, reason = excluded.reason, by_user = excluded.by_user, created_at = now();
  return v_until;
end;
$$;
revoke all on function public.admin_suspend_user(uuid, integer, text) from public, anon;
grant execute on function public.admin_suspend_user(uuid, integer, text) to authenticated;

-- 이용 제한 중인 사람 (사이트 운영자)
create function public.admin_list_suspensions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_site_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', p.display_name, 'handle', p.handle,
                                        'until', s.until, 'reason', s.reason, 'created_at', s.created_at) order by s.until desc)
      from private.user_suspensions s
      join public.profiles p on p.id = s.user_id
     where s.until > now()
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_suspensions() from public, anon;
grant execute on function public.admin_list_suspensions() to authenticated;

-- ── 신고 알림 ─────────────────────────────────────────────────────────────
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('comment', 'reply', 'mention', 'join_request', 'join_approved', 'report'));

alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check
  check (push_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report']);
alter table public.notification_prefs alter column push_kinds set default array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report'];
-- 이미 받을 종류를 정한 사람도 새 종류(신고)는 켜 둠 (운영진에게만 오는 알림)
update public.notification_prefs set push_kinds = push_kinds || array['report'] where not ('report' = any (push_kinds));

create or replace function public.set_push_kinds(p_kinds text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;

-- 새 신고 → 처리할 사람에게 (글 · 댓글: 그 Stack 의 게시판 관리 권한, 모두: 사이트 운영자). 신고한 사람은 밝히지 않음
-- 같은 대상의 안 읽은 신고 알림이 있으면 더 만들지 않음. 대상은 post_id · comment_id 로 (Stack 신고는 둘 다 비움)
create function private.on_report_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r         record;
  v_post    uuid := case when new.target_type = 'post' then new.target_id end;
  v_comment uuid := case when new.target_type = 'comment' then new.target_id end;
begin
  if v_comment is not null then
    select post_id into v_post from public.stack_comments where id = v_comment;
  end if;
  for r in
    select distinct u.user_id from (
      select m.user_id
        from public.stack_members m
       where new.target_type in ('post', 'comment') and m.stack_id = new.stack_id
         and (m.role in ('owner', 'admin')
              or exists (select 1 from public.stack_member_classes mc where mc.stack_id = m.stack_id and mc.user_id = m.user_id))
         and 'manage_boards' = any (private.stack_permissions_of(new.stack_id, m.user_id))
      union
      select a.user_id from private.site_admins a
    ) u
    join public.profiles p on p.id = u.user_id and p.agreed_at is not null and p.deletion_scheduled_for is null
    where u.user_id is distinct from new.reporter_id
    limit 200
  loop
    if not exists (
      select 1 from public.notifications x
       where x.user_id = r.user_id and x.kind = 'report' and x.read_at is null and x.stack_id = new.stack_id
         and x.post_id is not distinct from v_post and x.comment_id is not distinct from v_comment) then
      insert into public.notifications (user_id, kind, stack_id, post_id, comment_id, actor_id, excerpt)
      values (r.user_id, 'report', new.stack_id, v_post, v_comment, null,
              private.report_reason_label(new.reason) || ' · ' ||
              case new.target_type when 'post' then '글' when 'comment' then '댓글' else 'Stack' end);
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.on_report_notify() from public, anon, authenticated;
create trigger reports_notify after insert on public.reports for each row execute function private.on_report_notify();

-- 기기 알림 문구: 신고 알림 추가, 같은 글 묶기는 댓글 계열만
create or replace function public.push_job(p_secret text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n        public.notifications;
  v_base   text := (select value from private.config where key = 'project_url');
  v_actor  text;
  v_stack  public.stacks;
  v_post   text;
  v_count  integer := 1;
  v_people integer := 1;
  v_line   text;
  v_body   text;
  v_url    text;
  v_tag    text;
  v_icon   text;
  v_lines  text[];
  v_avatar jsonb;
  v_who    public.profiles;
begin
  if not private.push_secret_ok(p_secret) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into n from public.notifications where id = p_id;
  -- 이미 읽었거나 오래된 알림은 보내지 않음
  if n.id is null or n.read_at is not null or n.created_at < now() - interval '1 hour' then
    return null;
  end if;
  if exists (select 1 from public.notification_prefs where user_id = n.user_id and not (n.kind = any (push_kinds))) then
    return null;
  end if;
  select display_name into v_actor from public.profiles where id = n.actor_id;
  v_actor := coalesce(v_actor, '누군가');
  select * into v_stack from public.stacks where id = n.stack_id;
  select title into v_post from public.stack_posts where id = n.post_id;

  -- 같은 글의 안 읽은 알림 (합쳐 보여 줌)
  if n.post_id is not null and n.kind in ('comment', 'reply', 'mention') then
    select count(*), count(distinct actor_id) into v_count, v_people
      from public.notifications
     where user_id = n.user_id and post_id = n.post_id and kind in ('comment', 'reply', 'mention') and read_at is null and created_at <= n.created_at;
  end if;

  v_line := case
    when n.post_id is not null and v_people > 1 then v_actor || '님 외 ' || (v_people - 1) || '명이 댓글을 남겼어요'
    when n.post_id is not null and v_count > 1 then v_actor || '님이 댓글 ' || v_count || '개를 남겼어요'
    when n.kind = 'comment' then v_actor || '님이 내 글에 댓글을 남겼어요'
    when n.kind = 'reply' then v_actor || '님이 내 댓글에 답글을 남겼어요'
    when n.kind = 'mention' then v_actor || '님이 나에게 답글을 남겼어요'
    when n.kind = 'join_request' then v_actor || '님이 가입을 신청했어요'
    when n.kind = 'join_approved' then '가입이 승인됐어요'
    when n.kind = 'report' then '새 신고가 들어왔어요'
  end;
  v_lines := array[v_line];
  if v_post is not null then
    v_lines := v_lines || ('「' || left(v_post, 60) || '」');
  end if;
  if n.excerpt <> '' then
    v_lines := v_lines || n.excerpt;
  end if;
  v_body := left(array_to_string(v_lines, E'\n'), 300);

  v_url := case
    when n.kind in ('comment', 'reply', 'mention') then 's/' || v_stack.slug || '/p/' || n.post_id
    when n.kind = 'join_request' then 's/' || v_stack.slug || '/settings/members'
    when n.kind = 'report' and exists (select 1 from private.site_admins where user_id = n.user_id) then 'admin'
    when n.kind = 'report' then 's/' || v_stack.slug || '/settings/reports'
    else 's/' || v_stack.slug
  end;
  v_tag := case when n.post_id is not null and n.kind in ('comment', 'reply', 'mention') then 'post-' || n.post_id else 'n-' || n.id end;
  -- 보낸 사람 사진, 없으면 Stack 로고
  v_icon := case when n.kind <> 'join_approved' and n.actor_id is not null then private.avatar_url_of(n.actor_id) end;
  if v_icon is null and v_stack.logo_path is not null then
    v_icon := v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path;
  end if;
  -- 알림 그림 모양: 사람은 원형, Stack 은 둥근 사각형 (서비스 워커가 깎아서 띄움). 사진이 없으면 첫 글자 + 색
  select * into v_who from public.profiles where id = n.actor_id;
  v_avatar := case
    when n.kind <> 'join_approved' and v_who.id is not null then jsonb_build_object(
      'shape', 'circle',
      'url', private.avatar_url_of(v_who.id),
      'letter', upper(left(btrim(v_who.display_name), 1)),
      'color', '#4169FF')
    else jsonb_build_object(
      'shape', 'rounded',
      'url', case when v_stack.logo_path is not null then v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path end,
      'letter', upper(left(btrim(v_stack.name), 1)),
      'color', v_stack.logo_color)
  end;

  return jsonb_build_object(
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_public' limit 1),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_private' limit 1),
    'subject', coalesce((select value from private.config where key = 'push_subject'), v_base),
    -- 예전 함수용
    'title', v_stack.name,
    'body', v_body,
    'url', v_url,
    'tag', v_tag,
    -- 서비스 워커에 그대로 가는 내용
    'payload', jsonb_build_object(
      'title', v_stack.name,
      'body', v_body,
      'url', v_url,
      'tag', v_tag,
      'icon', v_icon,
      'avatar', v_avatar,
      'read', jsonb_build_object('endpoint', v_base || '/functions/v1/push', 'id', n.id, 'token', private.push_sign(n.id))
    ),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                        from public.push_subscriptions s where s.user_id = n.user_id), '[]'::jsonb)
  );
end;
$$;
