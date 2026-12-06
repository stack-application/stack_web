-- 메시지 기기 알림: 받는 사람이 그 대화를 보고 있으면 보내지 않음
-- 대화를 보고 있으면 화면이 새 메시지를 받자마자 mark_conversation_read 를 불러 메시지 알림을 지움
-- → push_job 이 메시지 알림은 보낸 뒤 2.5초까지 기다렸다가 아직 남아 있을 때만 보냄
-- (서버 함수의 호출 제한 시간 8초 · pg_net 10초 안. 나머지 내용은 지금 함수 그대로)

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
  v_wait   double precision;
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
  -- 메시지: 보낸 뒤 2.5초까지 기다렸다가, 그사이 받는 사람이 대화를 보고 있어 읽었으면(알림이 지워짐) 보내지 않음
  if n.kind = 'message' then
    v_wait := extract(epoch from (n.created_at + interval '2.5 seconds' - clock_timestamp()));
    if v_wait > 0 then
      perform pg_sleep(least(v_wait, 3));
    end if;
    if not exists (select 1 from public.notifications where id = p_id and read_at is null) then
      return null;
    end if;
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
    when n.kind = 'welcome' then '환영해요! ' || coalesce(v_stack.name, 'Stack') || ' 의 새 멤버가 됐어요'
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
  elsif n.excerpt <> '' and n.kind not in ('message', 'welcome') then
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
$function$;
