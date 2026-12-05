-- 기기 알림 자세히
--   · 왼쪽 그림: 보낸 사람 프로필 사진 (없으면 Stack 로고)
--   · 같은 글의 알림은 하나로 합침 (tag = 글). 안 읽은 게 여럿이면 "○○님 외 N명" · "댓글 N개"
--   · 글 제목 한 줄 더
--   · "읽음으로 표시" 버튼: 알림마다 서명(HMAC, 호출 비밀로 만듦)을 붙여 보내고, 서버 함수가 push_mark_read 로 확인 후 읽음 처리
--     (서비스 워커에는 로그인 정보가 없어서 서명으로만 확인. 서명은 그 알림 · 그 글의 앞선 알림만 읽음으로 바꿀 수 있음)
--   · 서버 함수는 payload 를 그대로 보냄 → 문구 · 모양을 바꿔도 다시 배포할 필요 없음 (예전 함수용 title/body/url/tag 도 함께 둠)

create function private.push_sign(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(p_id::text, s.decrypted_secret, 'sha256'), 'hex')
    from vault.decrypted_secrets s
   where s.name = 'stack_push_hook_secret'
   limit 1;
$$;
revoke all on function private.push_sign(uuid) from public, anon, authenticated;

create function private.avatar_url_of(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when p.avatar_path is not null then (select value from private.config where key = 'project_url') || '/storage/v1/object/public/avatars/' || p.avatar_path
           when p.avatar_url ~ '^https://' then p.avatar_url
         end
    from public.profiles p
   where p.id = p_user;
$$;
revoke all on function private.avatar_url_of(uuid) from public, anon, authenticated;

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
  if n.post_id is not null then
    select count(*), count(distinct actor_id) into v_count, v_people
      from public.notifications
     where user_id = n.user_id and post_id = n.post_id and read_at is null and created_at <= n.created_at;
  end if;

  v_line := case
    when n.post_id is not null and v_people > 1 then v_actor || '님 외 ' || (v_people - 1) || '명이 댓글을 남겼어요'
    when n.post_id is not null and v_count > 1 then v_actor || '님이 댓글 ' || v_count || '개를 남겼어요'
    when n.kind = 'comment' then v_actor || '님이 내 글에 댓글을 남겼어요'
    when n.kind = 'reply' then v_actor || '님이 내 댓글에 답글을 남겼어요'
    when n.kind = 'mention' then v_actor || '님이 나에게 답글을 남겼어요'
    when n.kind = 'join_request' then v_actor || '님이 가입을 신청했어요'
    when n.kind = 'join_approved' then '가입이 승인됐어요'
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
    else 's/' || v_stack.slug
  end;
  v_tag := case when n.post_id is not null then 'post-' || n.post_id else 'n-' || n.id end;
  -- 보낸 사람 사진, 없으면 Stack 로고
  v_icon := case when n.kind <> 'join_approved' and n.actor_id is not null then private.avatar_url_of(n.actor_id) end;
  if v_icon is null and v_stack.logo_path is not null then
    v_icon := v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path;
  end if;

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
      'read', jsonb_build_object('endpoint', v_base || '/functions/v1/push', 'id', n.id, 'token', private.push_sign(n.id))
    ),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                        from public.push_subscriptions s where s.user_id = n.user_id), '[]'::jsonb)
  );
end;
$$;

-- "읽음으로 표시" (서버 함수가 서명을 받아 부름): 그 알림 + 같은 글의 앞선 안 읽은 알림
create function public.push_mark_read(p_id uuid, p_token text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n   public.notifications;
  v_n integer;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_token is distinct from private.push_sign(p_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into n from public.notifications where id = p_id;
  if n.id is null then
    return 0;
  end if;
  update public.notifications
     set read_at = now()
   where user_id = n.user_id and read_at is null
     and (id = n.id or (n.post_id is not null and post_id = n.post_id and created_at <= n.created_at));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.push_mark_read(uuid, text) from public, anon, authenticated;
grant execute on function public.push_mark_read(uuid, text) to service_role;
