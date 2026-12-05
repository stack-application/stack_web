-- ─────────────────────────────────────────────────────────────────────────────
-- Stack 탐색 · 알림 · 기기 알림(백그라운드)
--
--   · 탐색: Stack 소개(description) + 멤버 수 · 글 수 · 마지막 글 시각 (private.stack_stats, 트리거가 맞춤)
--     목록은 explore_stacks 함수로 (삭제 유예 중인 Stack 은 빠짐)
--   · 알림: notifications — 내 것만 보임. 만들기는 트리거로만 (댓글 · 답글 · 가입 신청 · 가입 승인)
--     받는 사람이 그 글을 읽을 수 없으면 만들지 않음. 90일 지나면 지움
--   · 기기 알림: push_subscriptions — 사용자가 동의(consent_version)하고 켠 기기만
--     알림이 생기면 pg_net 으로 서버 함수(push)를 부르고, 서버 함수가 push_job 으로 내용 · 기기를 받아 보냄
--     비밀 값(VAPID 키 · 호출 비밀)은 Vault 에만: stack_vapid_public · stack_vapid_private · stack_push_hook_secret
--     (supabase/scripts/push-setup.mjs 가 만들어 등록 — 코드 · 채팅에 두지 않음). 없으면 보내지 않음
--   · 기기 주소는 브라우저 알림 서비스 주소만 받음 (서버 함수가 아무 곳으로나 요청을 보내지 않게)
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 탐색 ──────────────────────────────────────────────────────────────────
alter table public.stacks
  add column description text check (description is null or (char_length(description) <= 160 and description !~ '[[:cntrl:]]'));
grant select (description) on public.stacks to anon, authenticated;

create table private.stack_stats (
  stack_id     uuid primary key references public.stacks (id) on delete cascade,
  member_count integer not null default 0,
  post_count   integer not null default 0,
  last_post_at timestamptz
);
alter table private.stack_stats enable row level security;
insert into private.stack_stats (stack_id, member_count, post_count, last_post_at)
select s.id,
       (select count(*) from public.stack_members m where m.stack_id = s.id),
       (select count(*) from public.stack_posts p where p.stack_id = s.id),
       (select max(p.created_at) from public.stack_posts p where p.stack_id = s.id)
  from public.stacks s;
create index stack_stats_members on private.stack_stats (member_count desc);
create index stack_stats_active on private.stack_stats (last_post_at desc nulls last);

-- 수 맞추기: 행은 Stack 을 만들 때만 생김 (지워지는 중에 다시 만들어 외래 키가 깨지지 않게 나머지는 update 만)
create function private.on_stack_stats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'stacks' then
    insert into private.stack_stats (stack_id) values (new.id) on conflict do nothing;
    return new;
  elsif tg_table_name = 'stack_members' then
    if tg_op = 'INSERT' then
      update private.stack_stats set member_count = member_count + 1 where stack_id = new.stack_id;
      return new;
    end if;
    update private.stack_stats set member_count = greatest(member_count - 1, 0) where stack_id = old.stack_id;
    return old;
  else
    if tg_op = 'INSERT' then
      update private.stack_stats
         set post_count = post_count + 1, last_post_at = greatest(coalesce(last_post_at, new.created_at), new.created_at)
       where stack_id = new.stack_id;
      return new;
    end if;
    update private.stack_stats set post_count = greatest(post_count - 1, 0) where stack_id = old.stack_id;
    return old;
  end if;
end;
$$;
revoke all on function private.on_stack_stats() from public, anon, authenticated;
create trigger stacks_stats after insert on public.stacks for each row execute function private.on_stack_stats();
create trigger stack_members_stats after insert or delete on public.stack_members for each row execute function private.on_stack_stats();
create trigger stack_posts_stats after insert or delete on public.stack_posts for each row execute function private.on_stack_stats();

-- 탐색 목록: popular(멤버 많은) · active(최근 글) · new(새로 생긴). 검색어는 이름 · 주소 · 소개에서
create function public.explore_stacks(p_sort text default 'popular', p_query text default '', p_offset integer default 0, p_limit integer default 24)
returns table (
  id uuid, slug text, name text, description text, logo_path text, logo_color text, join_mode text,
  member_count integer, post_count integer, last_post_at timestamptz, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select replace(replace(replace(left(btrim(coalesce(p_query, '')), 40), '\', '\\'), '%', '\%'), '_', '\_') as t
  )
  select s.id, s.slug, s.name, s.description, s.logo_path, s.logo_color, s.join_mode,
         coalesce(st.member_count, 0), coalesce(st.post_count, 0), st.last_post_at, s.created_at
    from public.stacks s
    left join private.stack_stats st on st.stack_id = s.id
    cross join q
   where s.deletion_scheduled_for is null
     and (q.t = '' or s.name ilike '%' || q.t || '%' or s.slug ilike '%' || q.t || '%' or coalesce(s.description, '') ilike '%' || q.t || '%')
   order by
     case when p_sort = 'popular' then coalesce(st.member_count, 0) end desc nulls last,
     case when p_sort = 'active' then st.last_post_at end desc nulls last,
     s.created_at desc, s.id
  offset least(greatest(coalesce(p_offset, 0), 0), 2000)
   limit least(greatest(coalesce(p_limit, 24), 1), 50);
$$;
revoke all on function public.explore_stacks(text, text, integer, integer) from public;
grant execute on function public.explore_stacks(text, text, integer, integer) to anon, authenticated;

-- 소개 바꾸기 (기본 정보 권한)
create function public.update_stack_description(p_stack uuid, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desc text := nullif(btrim(regexp_replace(coalesce(p_description, ''), '\s+', ' ', 'g')), '');
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not public.has_stack_permission(p_stack, 'manage_info') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_desc is not null and (char_length(v_desc) > 160 or v_desc ~ '[[:cntrl:]]') then
    raise exception 'invalid_description' using errcode = 'P0001';
  end if;
  update public.stacks set description = v_desc where id = p_stack;
end;
$$;
revoke all on function public.update_stack_description(uuid, text) from public, anon;
grant execute on function public.update_stack_description(uuid, text) to authenticated;

-- ── 알림 ──────────────────────────────────────────────────────────────────
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('comment', 'reply', 'mention', 'join_request', 'join_approved')),
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  post_id    uuid references public.stack_posts (id) on delete cascade,
  comment_id uuid references public.stack_comments (id) on delete cascade,
  actor_id   uuid references public.profiles (id) on delete cascade,
  excerpt    text not null default '' check (char_length(excerpt) <= 120 and excerpt !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user on public.notifications (user_id, created_at desc);
create index notifications_unread on public.notifications (user_id) where read_at is null;
create index notifications_old on public.notifications (created_at);

grant select on public.notifications to authenticated;
create policy "알림: 내 것만" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.notifications;

-- 이 사람이 게시판을 읽을 수 있는지 (public.can_read_board 와 같은 규칙, 로그인한 사람 대신 p_user 로)
create function private.user_can_read_board(p_board uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when b.read_access = 'everyone' then true
      when not exists (select 1 from public.stack_members m where m.stack_id = b.stack_id and m.user_id = p_user) then false
      when 'manage_boards' = any (private.stack_permissions_of(b.stack_id, p_user)) then true
      when b.read_access = 'members' then true
      when b.read_access = 'classes' then exists (
        select 1 from public.stack_member_classes mc
         where mc.stack_id = b.stack_id and mc.user_id = p_user and mc.class_id = any (b.read_classes))
      else false
    end
      from public.stack_boards b
     where b.id = p_board), false);
$$;
revoke all on function private.user_can_read_board(uuid, uuid) from public, anon, authenticated;

-- 알림 하나 만들기 (스스로에게 · 동의 전 · 탈퇴 대기 · 글을 못 읽는 사람에게는 안 만듦)
create function private.notify(p_user uuid, p_kind text, p_stack uuid, p_post uuid, p_comment uuid, p_actor uuid, p_excerpt text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user is not distinct from p_actor then
    return;
  end if;
  if not exists (select 1 from public.profiles where id = p_user and agreed_at is not null and deletion_scheduled_for is null) then
    return;
  end if;
  if p_post is not null and not private.user_can_read_board((select board_id from public.stack_posts where id = p_post), p_user) then
    return;
  end if;
  -- 가입 신청은 같은 사람이 하루에 한 번만 (취소 · 다시 신청 반복으로 운영진에게 쏟아지지 않게)
  if p_kind = 'join_request' and exists (
    select 1 from public.notifications
     where user_id = p_user and kind = 'join_request' and stack_id = p_stack and actor_id = p_actor
       and created_at > now() - interval '1 day') then
    return;
  end if;
  insert into public.notifications (user_id, kind, stack_id, post_id, comment_id, actor_id, excerpt)
  values (p_user, p_kind, p_stack, p_post, p_comment, p_actor,
          left(btrim(regexp_replace(coalesce(p_excerpt, ''), '\s+', ' ', 'g')), 120));
end;
$$;
revoke all on function private.notify(uuid, text, uuid, uuid, uuid, uuid, text) from public, anon, authenticated;

-- 댓글: 답글이면 맨 위 댓글 쓴 사람(reply) · 답한 대상(mention), 그리고 글쓴이(comment). 한 사람에게 한 번만
create function private.on_comment_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post   public.stack_posts;
  v_parent uuid;
  v_done   uuid[] := array[]::uuid[];
begin
  select * into v_post from public.stack_posts where id = new.post_id;
  if v_post.id is null then
    return new;
  end if;
  if new.parent_id is not null then
    select author_id into v_parent from public.stack_comments where id = new.parent_id;
    if v_parent is not null then
      perform private.notify(v_parent, 'reply', new.stack_id, new.post_id, new.id, new.author_id, new.excerpt);
      v_done := v_done || v_parent;
    end if;
    if new.reply_to_user is not null and not (new.reply_to_user = any (v_done)) then
      perform private.notify(new.reply_to_user, 'mention', new.stack_id, new.post_id, new.id, new.author_id, new.excerpt);
      v_done := v_done || new.reply_to_user;
    end if;
  end if;
  if v_post.author_id is not null and not (v_post.author_id = any (v_done)) then
    perform private.notify(v_post.author_id, 'comment', new.stack_id, new.post_id, new.id, new.author_id, new.excerpt);
  end if;
  return new;
end;
$$;
revoke all on function private.on_comment_notify() from public, anon, authenticated;
create trigger stack_comments_notify after insert on public.stack_comments for each row execute function private.on_comment_notify();

-- 가입 신청: 가입을 받을 수 있는 사람들에게
create function private.on_join_request_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select m.user_id
      from public.stack_members m
     where m.stack_id = new.stack_id
       and (m.role in ('owner', 'admin')
            or exists (select 1 from public.stack_member_classes mc where mc.stack_id = m.stack_id and mc.user_id = m.user_id))
     limit 200
  loop
    if 'manage_joins' = any (private.stack_permissions_of(new.stack_id, r.user_id)) then
      perform private.notify(r.user_id, 'join_request', new.stack_id, null, null, new.user_id, '');
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.on_join_request_notify() from public, anon, authenticated;
create trigger stack_join_requests_notify after insert on public.stack_join_requests for each row execute function private.on_join_request_notify();

-- 가입 승인: 승인된 사람에게 (기존 함수 + 알림)
create or replace function public.review_join_request(p_stack uuid, p_user uuid, p_approve boolean)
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
    if found then
      perform private.notify(p_user, 'join_approved', p_stack, null, null, (select auth.uid()), '');
    end if;
  end if;
end;
$$;

-- 읽음 (p_ids 가 없으면 전부)
create function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n   integer;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.notifications
     set read_at = now()
   where user_id = v_uid and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- 모두 지우기
create function public.clear_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.notifications where user_id = (select auth.uid());
end;
$$;
revoke all on function public.clear_notifications() from public, anon;
grant execute on function public.clear_notifications() to authenticated;

-- ── 기기 알림 (백그라운드) ────────────────────────────────────────────────
-- 받을 종류 (기기 알림에만 적용. 알림 목록에는 늘 쌓임)
create table public.notification_prefs (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  push_kinds text[] not null default array['comment', 'reply', 'mention', 'join_request', 'join_approved']
             check (push_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved']),
  updated_at timestamptz not null default now()
);
grant select on public.notification_prefs to authenticated;
create policy "알림 설정: 내 것만" on public.notification_prefs for select to authenticated
  using (user_id = (select auth.uid()));

create function public.set_push_kinds(p_kinds text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;
revoke all on function public.set_push_kinds(text[]) from public, anon;
grant execute on function public.set_push_kinds(text[]) to authenticated;

create table public.push_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  -- 브라우저 알림 서비스 주소만 (서버 함수가 이 주소로 요청을 보냄)
  endpoint        text not null unique check (
                    char_length(endpoint) <= 1000
                    and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com)/[!-~]+$'),
  p256dh          text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth            text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}$'),
  device          text not null default '' check (char_length(device) <= 80 and device !~ '[[:cntrl:]]'),
  consent_version text not null check (consent_version ~ '^push-[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  consented_at    timestamptz not null default now(),
  last_sent_at    timestamptz,
  failures        integer not null default 0,
  created_at      timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id, created_at desc);

-- 기기 목록 (암호 키는 안 보임)
grant select (id, endpoint, device, consent_version, consented_at, last_sent_at, created_at) on public.push_subscriptions to authenticated;
create policy "기기 알림: 내 것만" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

-- 이 기기 켜기: 동의 기록과 함께. 같은 기기를 다른 계정이 쓰던 것이면 넘겨받음. 한 사람 10대까지 (오래된 것부터 정리)
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text, p_consent text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_consent is null or p_consent !~ '^push-[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'consent_required' using errcode = 'P0001';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> v_uid;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device, consent_version)
    values (v_uid, p_endpoint, p_p256dh, p_auth,
            left(btrim(regexp_replace(coalesce(p_device, ''), '[[:cntrl:]]', '', 'g')), 80), p_consent)
    on conflict (endpoint) do update
       set p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device,
           consent_version = excluded.consent_version, consented_at = now(), failures = 0;
  exception when check_violation then
    raise exception 'invalid_subscription' using errcode = 'P0001';
  end;
  delete from public.push_subscriptions
   where id in (select id from public.push_subscriptions where user_id = v_uid order by created_at desc offset 10);
end;
$$;
revoke all on function public.save_push_subscription(text, text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text, text) to authenticated;

-- 끄기 (내 기기만). 탈퇴 대기 중에도 끌 수는 있게 (개인 정보를 줄이는 쪽이라)
create function public.remove_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where user_id = (select auth.uid()) and (endpoint = p_endpoint or id::text = p_endpoint);
end;
$$;
revoke all on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- 알림이 생기면: 켠 기기가 있고 받을 종류면 서버 함수 호출 (비밀이 등록되기 전에는 보내지 않음)
create function private.on_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (select 1 from public.push_subscriptions where user_id = new.user_id) then
    return new;
  end if;
  if exists (select 1 from public.notification_prefs where user_id = new.user_id and not (new.kind = any (push_kinds))) then
    return new;
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'stack_push_hook_secret' limit 1;
  select value into v_url from private.config where key = 'project_url';
  if v_secret is null or v_url is null then
    return new;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/push',
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-stack-push', v_secret),
    timeout_milliseconds := 10000
  );
  return new;
end;
$$;
revoke all on function private.on_notification_push() from public, anon, authenticated;
create trigger notifications_push after insert on public.notifications for each row execute function private.on_notification_push();

create function private.push_secret_ok(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null and exists (
    select 1 from vault.decrypted_secrets where name = 'stack_push_hook_secret' and decrypted_secret = p_secret);
$$;
revoke all on function private.push_secret_ok(text) from public, anon, authenticated;

-- 서버 함수용: 보낼 내용 · 기기 · VAPID 키 (서버 함수의 secret key 로만 부를 수 있음 + 호출 비밀 확인)
create function public.push_job(p_secret text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n       public.notifications;
  v_actor text;
  v_stack public.stacks;
  v_title text;
  v_post  text;
  v_head  text;
  v_body  text;
  v_url   text;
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

  v_head := case n.kind
    when 'comment' then v_actor || '님이 내 글에 댓글을 남겼어요'
    when 'reply' then v_actor || '님이 내 댓글에 답글을 남겼어요'
    when 'mention' then v_actor || '님이 나에게 답글을 남겼어요'
    when 'join_request' then v_actor || '님이 가입을 신청했어요'
    when 'join_approved' then '가입이 승인됐어요'
  end;
  v_title := v_stack.name;
  v_body := v_head || case
    when n.excerpt <> '' then E'\n' || n.excerpt
    when v_post is not null then E'\n' || v_post
    else ''
  end;
  -- 앱 안 주소 (앱 시작 경로 기준, 앞에 / 없음)
  v_url := case
    when n.kind in ('comment', 'reply', 'mention') then 's/' || v_stack.slug || '/p/' || n.post_id
    when n.kind = 'join_request' then 's/' || v_stack.slug || '/settings/members'
    else 's/' || v_stack.slug
  end;

  return jsonb_build_object(
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_public' limit 1),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_private' limit 1),
    'subject', coalesce((select value from private.config where key = 'push_subject'), 'https://lzhcosskrmbbjhahxguk.supabase.co'),
    'title', v_title,
    'body', left(v_body, 240),
    'url', v_url,
    'tag', n.id,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                        from public.push_subscriptions s where s.user_id = n.user_id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.push_job(text, uuid) from public, anon, authenticated;
grant execute on function public.push_job(text, uuid) to service_role;

-- 서버 함수용: 결과 (보냄 · 실패 · 없어진 기기)
create function public.push_done(p_secret text, p_sent text[], p_failed text[], p_gone text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.push_secret_ok(p_secret) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.push_subscriptions set last_sent_at = now(), failures = 0 where endpoint = any (coalesce(p_sent, '{}'));
  update public.push_subscriptions set failures = failures + 1 where endpoint = any (coalesce(p_failed, '{}'));
  delete from public.push_subscriptions where endpoint = any (coalesce(p_gone, '{}')) or failures >= 20;
end;
$$;
revoke all on function public.push_done(text, text[], text[], text[]) from public, anon, authenticated;
grant execute on function public.push_done(text, text[], text[], text[]) to service_role;

-- 오래된 알림 정리 (매일)
select cron.schedule(
  'stack-notifications-cleanup',
  '23 4 * * *',
  $$delete from public.notifications where created_at < now() - interval '90 days'$$
);
