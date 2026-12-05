-- 알림 두 종류 더하기
-- · post_like: 내 글 좋아요. 안 읽은 같은 글 좋아요 알림이 있으면 새 줄을 만들지 않고 합침 (가장 최근 사람 + 이 글을 좋아하는 나머지 사람 수, 맨 위로)
--   기기 알림은 처음 한 번만 (합칠 때는 줄이 새로 생기지 않으므로). 누르고 취소하고 다시 누르기를 반복해도 하루 한 번만
-- · notice: 가입한 Stack 의 새 공지 (공지로 쓰거나 공지로 고정할 때 멤버에게, 글을 읽을 수 있는 사람만 · 한 글에 한 번)
-- 함께 바꾸는 곳: 표 check(알림 · 설정) · push_job 문구 · set_push_kinds · (화면) notificationText · PUSH_KINDS

alter table public.notifications add column extra integer not null default 0 check (extra >= 0);
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice'));

-- 내 글 좋아요
create function private.on_like_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post   public.stack_posts;
  v_id     uuid;
  v_others integer;
begin
  select * into v_post from public.stack_posts where id = new.post_id;
  if v_post.id is null or v_post.hidden_at is not null or v_post.author_id is null or v_post.author_id = new.user_id then
    return null;
  end if;
  -- 같은 사람이 하루 안에 다시 누른 것 (누르고 취소하고 다시)
  if exists (select 1 from public.notifications
              where user_id = v_post.author_id and kind = 'post_like' and post_id = v_post.id and actor_id = new.user_id
                and created_at > now() - interval '1 day') then
    return null;
  end if;
  -- "○○님 외 N명": 지금 이 글을 좋아하는 다른 사람 수 (취소했다 다시 눌러도 늘지 않게 실제 좋아요로 셈)
  select greatest(count(*) - 1, 0) into v_others from public.stack_post_likes
   where post_id = v_post.id and user_id <> v_post.author_id;
  -- 안 읽은 같은 글 좋아요 알림이 있으면 합침 (가장 최근 사람으로 · 맨 위로)
  select id into v_id from public.notifications
   where user_id = v_post.author_id and kind = 'post_like' and post_id = v_post.id and read_at is null
   order by created_at desc limit 1;
  if v_id is not null then
    update public.notifications set actor_id = new.user_id, extra = v_others, created_at = now() where id = v_id;
    return null;
  end if;
  perform private.notify(v_post.author_id, 'post_like', v_post.stack_id, v_post.id, null, new.user_id, '');
  update public.notifications set extra = v_others
   where user_id = v_post.author_id and kind = 'post_like' and post_id = v_post.id and read_at is null and v_others > 0;
  return null;
end;
$$;
revoke all on function private.on_like_notify() from public, anon, authenticated;
create trigger stack_post_likes_notify after insert on public.stack_post_likes
  for each row execute function private.on_like_notify();

-- 새 공지
create function private.on_notice_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
begin
  if not new.notice or new.hidden_at is not null or (tg_op = 'UPDATE' and old.notice) then
    return null;
  end if;
  for m in
    select sm.user_id from public.stack_members sm
     where sm.stack_id = new.stack_id and sm.user_id is distinct from new.author_id
       and not exists (select 1 from public.notifications x where x.user_id = sm.user_id and x.kind = 'notice' and x.post_id = new.id)
     limit 5000
  loop
    perform private.notify(m.user_id, 'notice', new.stack_id, new.id, null, new.author_id, '');
  end loop;
  return null;
end;
$$;
revoke all on function private.on_notice_notify() from public, anon, authenticated;
create trigger stack_posts_notice_notify after insert or update of notice on public.stack_posts
  for each row execute function private.on_notice_notify();

-- 기기 알림으로 받을 종류: 새 종류도 고를 수 있게, 이미 고른 사람에게는 새 종류를 켠 채로 더함
alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check
  check (push_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice']);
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
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'report', 'post_like', 'notice']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;
update public.notification_prefs
   set push_kinds = array(select distinct k from unnest(push_kinds || array['post_like', 'notice']) k order by k)
 where true;

-- 기기 알림 문구 · 가는 곳 · 그림 (좋아요 · 공지)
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
$function$;
