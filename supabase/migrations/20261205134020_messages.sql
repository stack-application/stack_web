-- 메시지 (사람끼리 1:1 대화) · 차단 · 프로필 요약 · 친구
--
-- conversations: 두 사람의 대화 하나 (user_a < user_b 로 한 쌍에 하나). 마지막 메시지 · 각자 읽은 때 · 각자 지운 때
-- messages: 대화의 메시지 (2000자까지, 줄바꿈 허용)
-- user_blocks: 내가 차단한 사람 (차단하면 서로 메시지를 보낼 수 없음)
-- 쓰기는 함수로만 (send_message · mark_conversation_read · clear_conversation · block_user · unblock_user)
-- 보기: 대화 · 메시지는 두 사람만, 내가 지운 때 이전 메시지는 나에게 안 보임. 탈퇴하면 그 사람 대화 · 메시지는 함께 지워짐

create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  user_a          uuid not null references public.profiles (id) on delete cascade,
  user_b          uuid not null references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz,
  last_message    text not null default '' check (char_length(last_message) <= 120),
  last_sender     uuid,
  a_read_at       timestamptz,
  b_read_at       timestamptz,
  a_cleared_at    timestamptz,
  b_cleared_at    timestamptz,
  check (user_a < user_b),
  unique (user_a, user_b)
);
create index conversations_a on public.conversations (user_a, last_message_at desc);
create index conversations_b on public.conversations (user_b, last_message_at desc);

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 2000),
  created_at      timestamptz not null default now()
);
create index messages_conversation on public.messages (conversation_id, created_at desc);
create index messages_sender on public.messages (sender_id, created_at desc);

create table public.user_blocks (
  blocker    uuid not null references public.profiles (id) on delete cascade,
  blocked    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index user_blocks_blocked on public.user_blocks (blocked);

grant select on public.conversations, public.messages, public.user_blocks to authenticated;

create policy "대화: 두 사람만" on public.conversations for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy "메시지: 두 사람만 (내가 지운 때 이후)" on public.messages for select to authenticated
  using (exists (
    select 1 from public.conversations c
     where c.id = messages.conversation_id
       and ((c.user_a = (select auth.uid()) and messages.created_at > coalesce(c.a_cleared_at, '-infinity'))
         or (c.user_b = (select auth.uid()) and messages.created_at > coalesce(c.b_cleared_at, '-infinity')))
  ));
create policy "차단: 내가 한 것만" on public.user_blocks for select to authenticated
  using (blocker = (select auth.uid()));

alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.conversations;

-- 보내기 → 대화 id
create function public.send_message(p_to uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := (select auth.uid());
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '[\r\t]', '', 'g'), E' \n');
  v_a    uuid;
  v_b    uuid;
  v_conv uuid;
  v_at   timestamptz := clock_timestamp();
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_to is null or p_to = v_me then
    raise exception 'invalid_recipient' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = p_to and agreed_at is not null and deletion_scheduled_for is null) then
    raise exception 'invalid_recipient' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_blocks where blocker = v_me and blocked = p_to) then
    raise exception 'you_blocked' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_blocks where blocker = p_to and blocked = v_me) then
    raise exception 'blocked' using errcode = 'P0001';
  end if;
  if char_length(v_body) not between 1 and 2000 or v_body ~ '[\x01-\x09\x0b-\x1f\x7f]' then
    raise exception 'invalid_message' using errcode = 'P0001';
  end if;
  -- 너무 빨리 많이 보내지 않게 (1분에 30개)
  if (select count(*) from public.messages where sender_id = v_me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  v_a := least(v_me, p_to);
  v_b := greatest(v_me, p_to);
  insert into public.conversations (user_a, user_b) values (v_a, v_b)
  on conflict (user_a, user_b) do nothing;
  select id into v_conv from public.conversations where user_a = v_a and user_b = v_b;

  insert into public.messages (conversation_id, sender_id, body, created_at) values (v_conv, v_me, v_body, v_at);
  update public.conversations
     set last_message_at = v_at,
         last_message = left(regexp_replace(v_body, '\s+', ' ', 'g'), 120),
         last_sender = v_me,
         a_read_at = case when v_me = v_a then v_at else a_read_at end,
         b_read_at = case when v_me = v_b then v_at else b_read_at end
   where id = v_conv;
  return v_conv;
end;
$$;

create function public.mark_conversation_read(p_conv uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    return;
  end if;
  update public.conversations
     set a_read_at = case when user_a = v_me then clock_timestamp() else a_read_at end,
         b_read_at = case when user_b = v_me then clock_timestamp() else b_read_at end
   where id = p_conv and v_me in (user_a, user_b);
end;
$$;

-- 내 쪽에서만 지우기 (그 전 메시지가 나에게 안 보임 · 목록에서 빠짐, 새 메시지가 오면 다시 보임)
create function public.clear_conversation(p_conv uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.conversations
     set a_cleared_at = case when user_a = v_me then clock_timestamp() else a_cleared_at end,
         b_cleared_at = case when user_b = v_me then clock_timestamp() else b_cleared_at end,
         a_read_at = case when user_a = v_me then clock_timestamp() else a_read_at end,
         b_read_at = case when user_b = v_me then clock_timestamp() else b_read_at end
   where id = p_conv and v_me in (user_a, user_b);
end;
$$;

create function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_me then
    raise exception 'invalid_recipient' using errcode = 'P0001';
  end if;
  insert into public.user_blocks (blocker, blocked) values (v_me, p_user) on conflict do nothing;
end;
$$;

create function public.unblock_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.user_blocks where blocker = (select auth.uid()) and blocked = p_user;
end;
$$;

-- 내 대화 목록 (상대 · 마지막 메시지 · 안 읽은 수). 지운 뒤 새 메시지가 없는 대화는 빠짐
create function public.my_conversations(p_limit integer default 50, p_before timestamptz default null)
returns table (
  id uuid, other_id uuid, other_handle text, other_name text, other_avatar_url text, other_avatar_path text,
  last_message text, last_message_at timestamptz, last_from_me boolean, unread integer, blocked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id)
  select c.id, p.id, p.handle, p.display_name, p.avatar_url, p.avatar_path,
         c.last_message, c.last_message_at, c.last_sender = me.id,
         (select count(*)::integer from (
            select 1 from public.messages m
             where m.conversation_id = c.id and m.sender_id <> me.id
               and m.created_at > coalesce(case when c.user_a = me.id then c.a_read_at else c.b_read_at end, '-infinity')
               and m.created_at > coalesce(case when c.user_a = me.id then c.a_cleared_at else c.b_cleared_at end, '-infinity')
             limit 99) x),
         exists (select 1 from public.user_blocks b where b.blocker = me.id and b.blocked = p.id)
    from public.conversations c
    cross join me
    join public.profiles p on p.id = case when c.user_a = me.id then c.user_b else c.user_a end
   where me.id in (c.user_a, c.user_b)
     and c.last_message_at is not null
     and c.last_message_at > coalesce(case when c.user_a = me.id then c.a_cleared_at else c.b_cleared_at end, '-infinity')
     and (p_before is null or c.last_message_at < p_before)
   order by c.last_message_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

-- 안 읽은 메시지 수 (사이드바 배지, 99까지)
create function public.my_unread_messages()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from (
    select 1 from public.conversations c
      join public.messages m on m.conversation_id = c.id
     where (select auth.uid()) in (c.user_a, c.user_b)
       and m.sender_id <> (select auth.uid())
       and m.created_at > coalesce(case when c.user_a = (select auth.uid()) then c.a_read_at else c.b_read_at end, '-infinity')
       and m.created_at > coalesce(case when c.user_a = (select auth.uid()) then c.a_cleared_at else c.b_cleared_at end, '-infinity')
     limit 99) x;
$$;

-- 프로필 요약: 글 · 댓글 · 받은 좋아요 (가린 · 지운 것과 삭제 예정 Stack 은 빼고) · 운영하는 Stack 수
create function public.profile_summary(p_user uuid)
returns table (posts integer, comments integer, likes integer, stacks integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.stack_posts p join public.stacks s on s.id = p.stack_id
      where p.author_id = p_user and p.hidden_at is null and s.deletion_scheduled_for is null),
    (select count(*)::integer from public.stack_comments c join public.stack_posts p on p.id = c.post_id join public.stacks s on s.id = p.stack_id
      where c.author_id = p_user and not c.deleted and not c.hidden and s.deletion_scheduled_for is null),
    (select coalesce(sum(p.like_count), 0)::integer from public.stack_posts p join public.stacks s on s.id = p.stack_id
      where p.author_id = p_user and p.hidden_at is null and s.deletion_scheduled_for is null)
    + (select coalesce(sum(c.like_count), 0)::integer from public.stack_comments c join public.stack_posts p on p.id = c.post_id join public.stacks s on s.id = p.stack_id
      where c.author_id = p_user and not c.deleted and not c.hidden and s.deletion_scheduled_for is null),
    (select count(*)::integer from public.stack_members sm join public.stacks s on s.id = sm.stack_id
      where sm.user_id = p_user and sm.role in ('owner', 'admin') and s.deletion_scheduled_for is null)
  where exists (select 1 from public.profiles where id = p_user and agreed_at is not null and deletion_scheduled_for is null);
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.send_message(uuid, text)', 'public.mark_conversation_read(uuid)', 'public.clear_conversation(uuid)',
    'public.block_user(uuid)', 'public.unblock_user(uuid)', 'public.my_conversations(integer, timestamptz)', 'public.my_unread_messages()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.profile_summary(uuid) from public;
grant execute on function public.profile_summary(uuid) to anon, authenticated;


-- ── 친구 ─────────────────────────────────────────────────────────────────
-- friendships: 두 사람 한 쌍에 하나 (user_a < user_b). 요청 중(pending, 누가 보냈는지) · 친구(accepted)
-- 요청을 받으면 알림(friend_request), 받아들이면 보낸 사람에게 알림(friend_accepted). 서로 요청하면 바로 친구
-- 차단하면 친구 · 요청이 끊기고, 차단한 사이에는 요청할 수 없음
create table public.friendships (
  user_a       uuid not null references public.profiles (id) on delete cascade,
  user_b       uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
create index friendships_b on public.friendships (user_b);
grant select on public.friendships to authenticated;
create policy "친구: 두 사람만" on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
alter publication supabase_realtime add table public.friendships;

-- 친구 알림은 Stack 과 상관없음 → 알림의 Stack 을 비울 수 있게
alter table public.notifications alter column stack_id drop not null;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted'));
alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check
  check (push_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted']);
update public.notification_prefs
   set push_kinds = array(select distinct k from unnest(push_kinds || array['friend_request', 'friend_accepted']) k order by k)
 where true;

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
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;

-- 요청 보내기 (상대가 이미 나에게 요청했으면 바로 친구) → 'requested' | 'friends'
create function public.friend_request(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_a  uuid;
  v_b  uuid;
  f    public.friendships;
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_me
     or not exists (select 1 from public.profiles where id = p_user and agreed_at is not null and deletion_scheduled_for is null) then
    raise exception 'invalid_recipient' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_blocks where (blocker = v_me and blocked = p_user) or (blocker = p_user and blocked = v_me)) then
    raise exception 'blocked' using errcode = 'P0001';
  end if;
  v_a := least(v_me, p_user);
  v_b := greatest(v_me, p_user);
  select * into f from public.friendships where user_a = v_a and user_b = v_b for update;
  if found then
    if f.status = 'accepted' then
      return 'friends';
    end if;
    if f.requested_by = v_me then
      return 'requested';
    end if;
    update public.friendships set status = 'accepted', accepted_at = now() where user_a = v_a and user_b = v_b;
    perform private.notify(p_user, 'friend_accepted', null, null, null, v_me, '');
    return 'friends';
  end if;
  -- 너무 많이 보내지 않게 (하루 50번)
  if (select count(*) from public.friendships where requested_by = v_me and created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.friendships (user_a, user_b, requested_by) values (v_a, v_b, v_me);
  perform private.notify(p_user, 'friend_request', null, null, null, v_me, '');
  return 'requested';
end;
$$;

-- 받은 요청에 답하기 (받기 · 거절)
create function public.friend_respond(p_user uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.friendships
                  where user_a = least(v_me, p_user) and user_b = greatest(v_me, p_user) and status = 'pending' and requested_by = p_user) then
    raise exception 'request_not_found' using errcode = 'P0001';
  end if;
  if p_accept then
    update public.friendships set status = 'accepted', accepted_at = now()
     where user_a = least(v_me, p_user) and user_b = greatest(v_me, p_user);
    perform private.notify(p_user, 'friend_accepted', null, null, null, v_me, '');
  else
    delete from public.friendships where user_a = least(v_me, p_user) and user_b = greatest(v_me, p_user);
  end if;
  -- 요청 알림은 읽음으로
  update public.notifications set read_at = coalesce(read_at, now())
   where user_id = v_me and kind = 'friend_request' and actor_id = p_user;
end;
$$;

-- 끊기 · 보낸 요청 취소
create function public.friend_remove(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.friendships where user_a = least(v_me, p_user) and user_b = greatest(v_me, p_user);
end;
$$;

-- 내 친구 · 받은 요청 · 보낸 요청 (상대 정보와 함께)
create function public.my_friends()
returns table (user_id uuid, handle text, display_name text, avatar_url text, avatar_path text, state text, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.handle, p.display_name, p.avatar_url, p.avatar_path,
         case when f.status = 'accepted' then 'friend' when f.requested_by = (select auth.uid()) then 'outgoing' else 'incoming' end,
         coalesce(f.accepted_at, f.created_at)
    from public.friendships f
    join public.profiles p on p.id = case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end
   where (select auth.uid()) in (f.user_a, f.user_b)
     and p.deletion_scheduled_for is null and p.agreed_at is not null
   order by case when f.status = 'accepted' then 1 when f.requested_by = (select auth.uid()) then 2 else 0 end, p.display_name;
$$;

-- 차단하면 친구 · 요청도 끊김
create or replace function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_me then
    raise exception 'invalid_recipient' using errcode = 'P0001';
  end if;
  insert into public.user_blocks (blocker, blocked) values (v_me, p_user) on conflict do nothing;
  delete from public.friendships where user_a = least(v_me, p_user) and user_b = greatest(v_me, p_user);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.friend_request(uuid)', 'public.friend_respond(uuid, boolean)', 'public.friend_remove(uuid)', 'public.my_friends()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- 기기 알림: 친구 알림 문구 · 가는 곳 (Stack 이 없는 알림도)
create or replace function public.push_job(p_secret text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    when n.kind = 'post_like' and n.extra > 0 then v_actor || '님 외 ' || n.extra || '명이 내 글을 좋아해요'
    when n.kind = 'post_like' then v_actor || '님이 내 글을 좋아해요'
    when n.kind = 'notice' then '새 공지가 올라왔어요'
    when n.kind = 'friend_request' then v_actor || '님이 친구 요청을 보냈어요'
    when n.kind = 'friend_accepted' then v_actor || '님과 친구가 됐어요'
  end;
  -- 상대가 쓴 말 다음 줄에 어느 글인지 "글:" 로 따로 (글 제목을 상대의 말로 헷갈리지 않게)
  v_lines := array[v_line];
  if n.kind in ('comment', 'reply', 'mention') then
    v_lines := v_lines || case when n.excerpt <> '' then n.excerpt else '(사진)' end;
  elsif n.excerpt <> '' then
    v_lines := v_lines || n.excerpt;
  end if;
  if v_post is not null then
    v_lines := v_lines || ('글: ' || left(v_post, 60));
  end if;
  v_body := left(array_to_string(v_lines, E'\n'), 300);

  v_url := case
    when n.kind = 'friend_request' then 'friends'
    when n.kind = 'friend_accepted' then 'u/' || coalesce((select handle from public.profiles where id = n.actor_id), '')
    when n.kind in ('comment', 'reply', 'mention', 'post_like', 'notice') then 's/' || v_stack.slug || '/p/' || n.post_id
    when n.kind = 'join_request' then 's/' || v_stack.slug || '/settings/members'
    when n.kind = 'report' and exists (select 1 from private.site_admins where user_id = n.user_id) then 'admin'
    when n.kind = 'report' then 's/' || v_stack.slug || '/settings/reports'
    else 's/' || v_stack.slug
  end;
  v_tag := case when n.post_id is not null and n.kind in ('comment', 'reply', 'mention') then 'post-' || n.post_id else 'n-' || n.id end;
  -- 보낸 사람 사진, 없으면 Stack 로고
  v_icon := case when n.kind not in ('join_approved', 'notice') and n.actor_id is not null then private.avatar_url_of(n.actor_id) end;
  if v_icon is null and v_stack.logo_path is not null then
    v_icon := v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path;
  end if;
  -- 알림 그림 모양: 사람은 원형, Stack 은 둥근 사각형 (서비스 워커가 깎아서 띄움). 사진이 없으면 첫 글자 + 색
  select * into v_who from public.profiles where id = n.actor_id;
  v_avatar := case
    when n.kind not in ('join_approved', 'notice') and v_who.id is not null then jsonb_build_object(
      'shape', 'circle',
      'url', private.avatar_url_of(v_who.id),
      'letter', upper(left(btrim(v_who.display_name), 1)),
      'color', '#4169FF')
    else jsonb_build_object(
      'shape', 'rounded',
      'url', case when v_stack.logo_path is not null then v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path end,
      'letter', upper(left(btrim(coalesce(v_stack.name, 'S')), 1)),
      'color', coalesce(v_stack.logo_color, '#83A1F3'))
  end;

  return jsonb_build_object(
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_public' limit 1),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_private' limit 1),
    'subject', coalesce((select value from private.config where key = 'push_subject'), v_base),
    -- 예전 함수용
    'title', coalesce(v_stack.name, 'Stack'),
    'body', v_body,
    'url', v_url,
    'tag', v_tag,
    -- 서비스 워커에 그대로 가는 내용
    'payload', jsonb_build_object(
      'title', coalesce(v_stack.name, 'Stack'),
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
$function$;
