-- 1) 메시지 기기 알림 · 2) 사람 · 메시지 신고 · 4) 글 본문 검색
--
-- 1) 메시지가 오면 받는 사람에게 알림(kind 'message') → 기기 알림 (같은 사람 것은 하나로 갈아 끼움 · tag msg-<보낸 사람>)
--    알림 목록 · 안 읽은 수에는 넣지 않음(화면에서 뺌, 메시지 배지가 따로 있음). 대화를 읽거나 지우면 그 사람의 메시지 알림은 지움
-- 2) 신고 대상에 사람(user) · 메시지(message). Stack 이 없어서 사이트 운영자가 처리 (메시지는 지우기, 사람은 이용 제한)
--    메시지는 그 대화의 상대가 보낸 것만 신고 가능. 신고 당시 내용을 snapshot 으로 남김
-- 4) 글에 본문 글자(body_text)를 따로 두고(트리거가 채움) 제목 · 본문 부분 검색에 씀 (pg_trgm 색인)

-- ── 1) 메시지 알림 ──
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message'));
alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check check (push_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']);
update public.notification_prefs
   set push_kinds = array(select distinct k from unnest(push_kinds || array['message']) k order by k)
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
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;

create function private.on_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.conversations;
begin
  select * into c from public.conversations where id = new.conversation_id;
  perform private.notify(case when c.user_a = new.sender_id then c.user_b else c.user_a end, 'message', null, null, null, new.sender_id, new.body);
  return null;
end;
$$;
revoke all on function private.on_message_notify() from public, anon, authenticated;
create trigger messages_notify after insert on public.messages for each row execute function private.on_message_notify();

-- 읽거나 지우면 그 사람의 메시지 알림도 지움
create or replace function public.mark_conversation_read(p_conv uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  c    public.conversations;
begin
  if v_me is null then
    return;
  end if;
  update public.conversations
     set a_read_at = case when user_a = v_me then clock_timestamp() else a_read_at end,
         b_read_at = case when user_b = v_me then clock_timestamp() else b_read_at end
   where id = p_conv and v_me in (user_a, user_b)
  returning * into c;
  if c.id is not null then
    delete from public.notifications
     where user_id = v_me and kind = 'message' and actor_id = case when c.user_a = v_me then c.user_b else c.user_a end;
  end if;
end;
$$;

create or replace function public.clear_conversation(p_conv uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  c    public.conversations;
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.conversations
     set a_cleared_at = case when user_a = v_me then clock_timestamp() else a_cleared_at end,
         b_cleared_at = case when user_b = v_me then clock_timestamp() else b_cleared_at end,
         a_read_at = case when user_a = v_me then clock_timestamp() else a_read_at end,
         b_read_at = case when user_b = v_me then clock_timestamp() else b_read_at end
   where id = p_conv and v_me in (user_a, user_b)
  returning * into c;
  if c.id is not null then
    delete from public.notifications
     where user_id = v_me and kind = 'message' and actor_id = case when c.user_a = v_me then c.user_b else c.user_a end;
  end if;
end;
$$;

-- ── 2) 사람 · 메시지 신고 ──
alter table public.reports alter column stack_id drop not null;
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type in ('post', 'comment', 'stack', 'user', 'message'));
alter table public.reports drop constraint reports_action_check;
alter table public.reports add constraint reports_action_check
  check (action in ('hidden', 'unhidden', 'deleted', 'none', 'suspended', 'stack_deletion'));

create or replace function public.report_content(p_type text, p_target uuid, p_reason text, p_detail text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid    uuid := (select auth.uid());
  v_stack  uuid;
  v_snap   jsonb;
  v_detail text := left(btrim(regexp_replace(coalesce(p_detail, ''), '[\x00-\x09\x0B-\x1F\x7F]', '', 'g')), 1000);
  v_post   public.stack_posts;
  v_c      public.stack_comments;
  v_s      public.stacks;
  v_m      public.messages;
  v_p      public.profiles;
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
  elsif p_type = 'user' then
    -- 사람 신고: 운영자만 처리 (Stack 없음)
    select * into v_p from public.profiles where id = p_target;
    if v_p.id is null or v_p.id = v_uid then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    v_stack := null;
    v_snap := jsonb_build_object('title', v_p.display_name, 'excerpt', '@' || v_p.handle, 'author_id', v_p.id, 'author_name', v_p.display_name, 'handle', v_p.handle);
  elsif p_type = 'message' then
    -- 메시지 신고: 그 대화의 상대가 보낸 메시지만 (내가 볼 수 있는 대화)
    select * into v_m from public.messages where id = p_target;
    if v_m.id is null or v_m.sender_id = v_uid
       or not exists (select 1 from public.conversations c where c.id = v_m.conversation_id and v_uid in (c.user_a, c.user_b)) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    v_stack := null;
    v_snap := jsonb_build_object('excerpt', left(v_m.body, 300), 'author_id', v_m.sender_id,
                                 'author_name', (select display_name from public.profiles where id = v_m.sender_id),
                                 'handle', (select handle from public.profiles where id = v_m.sender_id),
                                 'sent_at', v_m.created_at);
  else
    raise exception 'invalid_type' using errcode = 'P0001';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, stack_id, reason, detail, snapshot)
  values (v_uid, p_type, p_target, v_stack, p_reason, v_detail, v_snap)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;
end;
$function$;

create or replace function public.list_reports(p_stack uuid DEFAULT NULL::uuid, p_status text DEFAULT 'open'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                 'stack', case when s.id is null then null else jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name) end,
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
          left join public.stacks s on s.id = r.stack_id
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
$function$;

create or replace function public.moderate(p_type text, p_target uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_post public.stack_posts;
  v_c    public.stack_comments;
  v_s    public.stacks;
  v_h    private.hidden_comments;
  v_m    public.messages;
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

  elsif p_type = 'message' then
    select * into v_m from public.messages where id = p_target;
    if v_m.id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not public.is_site_admin() or not public.is_account_active() or p_action <> 'delete' then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    delete from public.messages where id = p_target;

  else
    raise exception 'invalid_type' using errcode = 'P0001';
  end if;

  perform private.close_reports(p_type, p_target, 'resolved',
    case p_action when 'hide' then 'hidden' when 'unhide' then 'unhidden' else case when p_type = 'stack' then 'stack_deletion' else 'deleted' end end);
end;
$function$;

create or replace function private.on_report_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
       where x.user_id = r.user_id and x.kind = 'report' and x.read_at is null and x.stack_id is not distinct from new.stack_id
         and x.post_id is not distinct from v_post and x.comment_id is not distinct from v_comment) then
      insert into public.notifications (user_id, kind, stack_id, post_id, comment_id, actor_id, excerpt)
      values (r.user_id, 'report', new.stack_id, v_post, v_comment, null,
              private.report_reason_label(new.reason) || ' · ' ||
              case new.target_type when 'post' then '글' when 'comment' then '댓글' when 'user' then '사람' when 'message' then '메시지' else 'Stack' end);
    end if;
  end loop;
  return new;
end;
$function$;

-- 처리 완료 · 넘기기: Stack 없는 신고도 (사이트 운영자만)
create or replace function public.resolve_reports(p_type text, p_target uuid, p_status text)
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
  if not exists (select 1 from public.reports where target_type = p_type and target_id = p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select stack_id into v_stack from public.reports where target_type = p_type and target_id = p_target limit 1;
  if not private.can_moderate(p_type, v_stack) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.close_reports(p_type, p_target, p_status, 'none');
end;
$$;

create or replace function private.report_target_state(p_type text, p_target uuid)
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
    when 'user' then coalesce((select jsonb_build_object('exists', p.deletion_scheduled_for is null,
                                                         'suspended', exists (select 1 from private.user_suspensions s where s.user_id = p.id and s.until > now()))
                                 from public.profiles p where p.id = p_target), '{"exists": false}'::jsonb)
    when 'message' then jsonb_build_object('exists', exists (select 1 from public.messages m where m.id = p_target))
    else coalesce((select jsonb_build_object('exists', s.deletion_scheduled_for is null, 'deletion', s.deletion_scheduled_for) from public.stacks s where s.id = p_target),
                  '{"exists": false}'::jsonb)
  end;
$$;

-- ── 4) 글 본문 검색 ──
create extension if not exists pg_trgm with schema extensions;

/** 글 내용(TipTap 문서)에서 글자만 */
create function private.doc_text(p_doc jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(string_agg(t #>> '{}', ' '), ''), 20000)
    from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.**.text') t;
$$;
revoke all on function private.doc_text(jsonb) from public, anon, authenticated;

alter table public.stack_posts add column body_text text not null default '';
update public.stack_posts set body_text = private.doc_text(content) where true;

create function private.on_post_body_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.body_text := private.doc_text(new.content);
  return new;
end;
$$;
revoke all on function private.on_post_body_text() from public, anon, authenticated;
create trigger stack_posts_body_text before insert or update of content on public.stack_posts
  for each row execute function private.on_post_body_text();

create index stack_posts_title_trgm on public.stack_posts using gin (title extensions.gin_trgm_ops);
create index stack_posts_body_trgm on public.stack_posts using gin (body_text extensions.gin_trgm_ops);

-- 기기 알림: 메시지 (제목은 보낸 사람, 내용은 메시지, 누르면 그 대화)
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
    when n.kind = 'message' then case when n.excerpt <> '' then n.excerpt else '메시지를 보냈어요' end
  end;
  -- 상대가 쓴 말 다음 줄에 어느 글인지 "글:" 로 따로 (글 제목을 상대의 말로 헷갈리지 않게)
  v_lines := array[v_line];
  if n.kind in ('comment', 'reply', 'mention') then
    v_lines := v_lines || case when n.excerpt <> '' then n.excerpt else '(사진)' end;
  elsif n.excerpt <> '' and n.kind <> 'message' then
    v_lines := v_lines || n.excerpt;
  end if;
  if v_post is not null then
    v_lines := v_lines || ('글: ' || left(v_post, 60));
  end if;
  v_body := left(array_to_string(v_lines, E'\n'), 300);

  v_url := case
    when n.kind = 'message' then 'messages/' || coalesce((select handle from public.profiles where id = n.actor_id), '')
    when n.kind = 'friend_request' then 'friends'
    when n.kind = 'friend_accepted' then 'u/' || coalesce((select handle from public.profiles where id = n.actor_id), '')
    when n.kind in ('comment', 'reply', 'mention', 'post_like', 'notice') then 's/' || v_stack.slug || '/p/' || n.post_id
    when n.kind = 'join_request' then 's/' || v_stack.slug || '/settings/members'
    when n.kind = 'report' and exists (select 1 from private.site_admins where user_id = n.user_id) then 'admin'
    when n.kind = 'report' then 's/' || v_stack.slug || '/settings/reports'
    else 's/' || v_stack.slug
  end;
  v_tag := case when n.kind = 'message' then 'msg-' || n.actor_id when n.post_id is not null and n.kind in ('comment', 'reply', 'mention') then 'post-' || n.post_id else 'n-' || n.id end;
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
    'title', case when n.kind = 'message' then v_actor else coalesce(v_stack.name, 'Stack') end,
    'body', v_body,
    'url', v_url,
    'tag', v_tag,
    -- 서비스 워커에 그대로 가는 내용
    'payload', jsonb_build_object(
      'title', case when n.kind = 'message' then v_actor else coalesce(v_stack.name, 'Stack') end,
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
