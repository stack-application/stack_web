-- 환영 메시지: 운영진(manage_info)이 블록 에디터로 쓰고 켜 두면, 새 멤버에게
--   · 알림 'welcome' ("○○ 에 오신 걸 환영해요" — 보낸 사람은 Stack, 운영진 개인이 아님)
--   · Stack 첫 화면 맨 위 환영 카드 (가입하고 14일 동안, '확인'을 누르면 다시 안 나옴)
-- · stack_welcomes: Stack 마다 하나 (켜기 · 내용). 멤버 · 운영진만 읽음. 쓰기는 save_stack_welcome 로만
-- · stack_welcome_dismissals: 내가 닫은 것 (나만 보임). dismiss_stack_welcome
-- · 사진 정리(cleanup_unused_post_media)가 환영 메시지 속 사진도 찾게
-- · 운영 기록: 'welcome.update'. 그리고 Stack 을 만드는 순간 생기는 기본 설정(클래스 등)은 기록하지 않음

create table public.stack_welcomes (
  stack_id   uuid primary key references public.stacks (id) on delete cascade,
  enabled    boolean not null default false,
  content    jsonb not null default '{"type":"doc","content":[]}'::jsonb check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 200000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.stack_welcome_dismissals (
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (stack_id, user_id)
);
create index stack_welcome_dismissals_user on public.stack_welcome_dismissals (user_id);

grant select on public.stack_welcomes, public.stack_welcome_dismissals to authenticated;
create policy "환영 메시지: 멤버 · 운영진" on public.stack_welcomes for select to authenticated
  using (exists (select 1 from public.stack_members m where m.stack_id = stack_welcomes.stack_id and m.user_id = (select auth.uid()))
         or public.has_stack_permission(stack_id, 'manage_info'));
create policy "환영 카드 닫음: 내 것만" on public.stack_welcome_dismissals for select to authenticated
  using (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.stack_welcomes;

create function public.save_stack_welcome(p_stack uuid, p_enabled boolean, p_content jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_base text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
begin
  if v_uid is null or not public.is_account_active() or not public.has_stack_permission(p_stack, 'manage_info') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 200000 then
    raise exception 'invalid_welcome' using errcode = 'P0001';
  end if;
  -- 사진 · 파일은 이 Stack 의 저장소 것만
  if exists (
    select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image" || @.type == "file").attrs.src') s
     where s #>> '{}' is null
        or (left(s #>> '{}', char_length(v_base || 'post-media/' || p_stack::text || '/')) <> v_base || 'post-media/' || p_stack::text || '/'
            and left(s #>> '{}', char_length(v_base || 'post-files/' || p_stack::text || '/')) <> v_base || 'post-files/' || p_stack::text || '/')
  ) then
    raise exception 'invalid_welcome' using errcode = 'P0001';
  end if;
  insert into public.stack_welcomes (stack_id, enabled, content, updated_by, updated_at)
  values (p_stack, coalesce(p_enabled, false), p_content, v_uid, now())
  on conflict (stack_id) do update set enabled = excluded.enabled, content = excluded.content, updated_by = excluded.updated_by, updated_at = now();
  perform private.audit(p_stack, 'welcome.update', null, jsonb_build_object('enabled', coalesce(p_enabled, false)));
end;
$$;
revoke all on function public.save_stack_welcome(uuid, boolean, jsonb) from public, anon;
grant execute on function public.save_stack_welcome(uuid, boolean, jsonb) to authenticated;

create function public.dismiss_stack_welcome(p_stack uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.stack_welcome_dismissals (stack_id, user_id) values (p_stack, (select auth.uid()))
  on conflict do nothing;
end;
$$;
revoke all on function public.dismiss_stack_welcome(uuid) from public, anon;
grant execute on function public.dismiss_stack_welcome(uuid) to authenticated;

-- ── 알림 'welcome' ──
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'welcome', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message'));
alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check check (push_kinds <@ array['comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'welcome', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']);
update public.notification_prefs
   set push_kinds = array(select distinct k from unnest(push_kinds || array['welcome']) k order by k)
 where 'join_approved' = any (push_kinds);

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
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'welcome', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;

-- 새 멤버가 되면 (환영 메시지가 켜져 있고 내용이 있을 때) 알림 — 보낸 사람 없음(Stack)
create function private.on_member_welcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'member' and exists (
    select 1 from public.stack_welcomes w
     where w.stack_id = new.stack_id and w.enabled and jsonb_array_length(coalesce(w.content -> 'content', '[]'::jsonb)) > 0) then
    perform private.notify(new.user_id, 'welcome', new.stack_id, null, null, null, (select name from public.stacks where id = new.stack_id));
  end if;
  return null;
end;
$$;
revoke all on function private.on_member_welcome() from public, anon, authenticated;
create trigger stack_members_welcome after insert on public.stack_members for each row execute function private.on_member_welcome();

-- 운영 기록: Stack 을 만드는 그 순간(같은 일 안)의 기본 설정은 남기지 않음
create or replace function private.audit(p_stack uuid, p_action text, p_target uuid, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or p_stack is null
     or not exists (select 1 from public.stacks where id = p_stack and created_at < now()) then
    return;
  end if;
  insert into public.stack_audit_log (stack_id, actor_id, action, target_user, detail)
  values (p_stack, v_actor, p_action, p_target, coalesce(p_detail, '{}'::jsonb));
end;
$$;

-- ── 기기 알림 문구: 환영 ──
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

-- ── 사진 정리: 환영 메시지 속 사진 · 파일도 찾음 ──
CREATE OR REPLACE FUNCTION private.cleanup_unused_post_media()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_refs  text[];
  v_names text[];
  v_total integer := 0;
  v_bucket text;
begin
  -- 쓰이는 주소 모두: "버킷/경로" (블록 종류와 상관없이 내용 어디에 있든)
  select coalesce(array_agg(distinct m[1] || '/' || m[2]), '{}') into v_refs
    from (
      select content::text t from public.stack_posts
      union all select content::text from public.stack_comments where content is not null
      union all select content::text from public.stack_post_drafts
      union all select content::text from public.stack_homes
      union all select content::text from public.stack_welcomes
      union all select content::text from private.hidden_comments
      union all select snapshot::text from public.reports where snapshot is not null
      union all select config::text from public.stack_widgets
    ) s
    cross join lateral regexp_matches(s.t, '/storage/v1/object/public/(post-media|post-files)/([0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+)', 'g') m;

  -- 안전장치: 글에 우리 주소가 있는데 하나도 못 찾았다면(뽑기가 고장) 아무것도 지우지 않음
  if cardinality(v_refs) = 0
     and exists (select 1 from public.stack_posts where content::text like '%/object/public/post-media/%' or content::text like '%/object/public/post-files/%') then
    raise warning 'cleanup_unused_post_media: 쓰이는 주소를 찾지 못해 건너뜀';
    return 0;
  end if;

  foreach v_bucket in array array['post-media', 'post-files'] loop
    select coalesce(array_agg(x.name), '{}') into v_names
      from (
        select o.name from storage.objects o
         where o.bucket_id = v_bucket
           and o.created_at < now() - interval '1 day'
           and o.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+$'
           and not ((v_bucket || '/' || o.name) = any (v_refs))
         limit 500
      ) x;
    perform private.enqueue_storage_deletion(v_bucket, v_names);
    v_total := v_total + cardinality(v_names);
  end loop;
  return v_total;
end;
$function$;
