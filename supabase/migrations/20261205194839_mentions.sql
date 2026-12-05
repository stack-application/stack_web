-- @이름 부르기: 글 · 댓글 에디터에서 '@' 로 사람을 골라 넣음 (mention 블록: attrs id · handle · label)
-- · 부른 사람에게 알림 'tagged' (글을 읽을 수 있는 사람만 — private.notify 가 거름). 고쳐서 새로 부른 사람에게만, 한 글에 20명까지
-- · 댓글에서 이미 다른 알림(댓글 · 답글)을 받는 사람에게는 겹쳐 보내지 않음
-- · 고르기 목록: mention_candidates (그 Stack 멤버 먼저, 찾는 말이 없으면 멤버만)
-- · 검색용 본문 글자(doc_text)에 부른 이름도

-- ── 알림 종류 ──
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message'));
alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check check (push_kinds <@ array['comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']);
update public.notification_prefs
   set push_kinds = array(select distinct k from unnest(push_kinds || array['tagged']) k order by k)
 where 'mention' = any (push_kinds);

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
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;

-- ── 문서 속 부른 사람 (중복 없이, 20명까지) ──
create function private.doc_mentions(p_doc jsonb)
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(x.id), array[]::uuid[])
    from (
      select distinct (s #>> '{}')::uuid as id
        from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.** ? (@.type == "mention").attrs.id') s
       where s #>> '{}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       limit 20
    ) x;
$$;
revoke all on function private.doc_mentions(jsonb) from public, anon, authenticated;

create function private.on_doc_tagged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new  uuid[] := private.doc_mentions(new.content);
  v_old  uuid[] := case when tg_op = 'UPDATE' then private.doc_mentions(old.content) else array[]::uuid[] end;
  v_user uuid;
  v_post public.stack_posts;
begin
  if cardinality(v_new) = 0 then
    return null;
  end if;
  if tg_table_name = 'stack_posts' then
    if new.hidden_at is not null then
      return null;
    end if;
    foreach v_user in array v_new loop
      if not (v_user = any (v_old)) then
        perform private.notify(v_user, 'tagged', new.stack_id, new.id, null, new.author_id, new.excerpt);
      end if;
    end loop;
  else
    if new.deleted or new.hidden then
      return null;
    end if;
    select * into v_post from public.stack_posts where id = new.post_id;
    if v_post.id is null or v_post.hidden_at is not null then
      return null;
    end if;
    foreach v_user in array v_new loop
      -- 이 댓글로 이미 알림(댓글 · 답글)을 받은 사람은 빼고
      if not (v_user = any (v_old))
         and not exists (select 1 from public.notifications where user_id = v_user and comment_id = new.id) then
        perform private.notify(v_user, 'tagged', new.stack_id, new.post_id, new.id, new.author_id, new.excerpt);
      end if;
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function private.on_doc_tagged() from public, anon, authenticated;

-- 이름순으로 기존 알림 트리거(stack_comments_notify) 다음에 돌아감
create trigger stack_posts_tagged after insert or update of content on public.stack_posts
  for each row execute function private.on_doc_tagged();
create trigger stack_comments_tagged after insert or update of content on public.stack_comments
  for each row execute function private.on_doc_tagged();

-- ── 고르기 목록 ──
create function public.mention_candidates(p_stack uuid, p_term text default '')
returns table (id uuid, handle text, display_name text, avatar_url text, avatar_path text, member boolean)
language sql
stable
set search_path = ''
as $$
  with t as (
    select replace(replace(replace(left(btrim(coalesce(p_term, '')), 30), '\', '\\'), '%', '\%'), '_', '\_') as term
  )
  select p.id, p.handle, p.display_name, p.avatar_url, p.avatar_path, (m.user_id is not null) as member
    from public.profiles p
    cross join t
    left join public.stack_members m on m.stack_id = p_stack and m.user_id = p.id
   where p.id <> (select auth.uid())
     and p.deletion_scheduled_for is null
     and case when t.term = '' then m.user_id is not null
              else p.handle ilike t.term || '%' or p.display_name ilike '%' || t.term || '%' end
   order by (m.user_id is not null) desc, (p.handle ilike t.term || '%') desc, p.display_name
   limit 8;
$$;
revoke all on function public.mention_candidates(uuid, text) from public, anon;
grant execute on function public.mention_candidates(uuid, text) to authenticated;

-- ── 검색용 본문 글자: 부른 이름도 ──
create or replace function private.doc_text(p_doc jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(string_agg(x, ' '), ''), 20000)
    from (
      select t #>> '{}' as x from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.**.text') t
      union all
      select '@' || (l #>> '{}') from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.** ? (@.type == "mention").attrs.label') l
    ) s;
$$;

-- ── 사이드바 Stack 배지: 나를 부른 것도 ──
create or replace function public.my_stack_badges()
 RETURNS TABLE(stack_id uuid, new_posts integer, mentions integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select sm.stack_id,
         (select count(*)::integer from (
            select 1 from public.stack_posts p
             where p.stack_id = sm.stack_id
               and p.created_at > coalesce(r.read_at, sm.joined_at)
               and p.author_id <> sm.user_id
               and p.hidden_at is null
               and private.user_can_read_board(p.board_id, sm.user_id)
             limit 99) x),
         (select count(*)::integer from public.notifications n
           where n.user_id = sm.user_id and n.stack_id = sm.stack_id and n.read_at is null
             and n.kind in ('comment', 'reply', 'mention', 'tagged'))
    from public.stack_members sm
    left join public.stack_reads r on r.user_id = sm.user_id and r.stack_id = sm.stack_id
   where sm.user_id = (select auth.uid());
$function$;

-- ── 기기 알림 문구 · 갈 곳 ──
CREATE OR REPLACE FUNCTION public.push_job(p_secret text, p_id uuid)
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
    when n.kind = 'tagged' and n.comment_id is not null then v_actor || '님이 댓글에서 나를 불렀어요'
    when n.kind = 'tagged' then v_actor || '님이 글에서 나를 불렀어요'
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
    when n.kind in ('comment', 'reply', 'mention', 'tagged', 'post_like', 'notice') then 's/' || v_stack.slug || '/p/' || n.post_id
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
$function$

;
