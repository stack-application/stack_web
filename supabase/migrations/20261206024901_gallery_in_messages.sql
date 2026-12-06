-- 갤러리 블록을 메시지에서도: 사진 여러 장을 한 번에 보내면 자동으로 갤러리로 묶임
-- · send_message: 갤러리 속 사진도 보낸 사람 폴더(message-media/<나>/)인지 확인
-- · 메시지가 지워질 때(on_message_release_media) 갤러리 속 사진도 정리
-- (두 함수 모두 지금 정의 그대로에서 사진 찾는 곳만 바꿈)

CREATE OR REPLACE FUNCTION public.send_message(p_to uuid, p_body text, p_content jsonb DEFAULT NULL::jsonb, p_reply_to uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me   uuid := (select auth.uid());
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '[\r\t]', '', 'g'), E' \n');
  v_a    uuid;
  v_b    uuid;
  v_conv uuid;
  v_at   timestamptz := clock_timestamp();
  v_base text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
  v_media text := v_base || 'message-media/';
  v_files text := v_base || 'message-files/';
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
  -- 블록 내용(선택): 문서 모양 · 크기 · 사진 · 파일은 보낸 사람이 올린 것만
  if p_content is not null then
    if jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 100000 then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from (
        select x from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image").attrs.src') x
        union all
        select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.src') x
      ) q (s)
       where s #>> '{}' is null or left(s #>> '{}', char_length(v_media || v_me::text || '/')) <> v_media || v_me::text || '/'
    ) or exists (
      select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "file").attrs.src') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(v_files || v_me::text || '/')) <> v_files || v_me::text || '/'
    ) then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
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

  -- 답장: 같은 대화 · 내가 볼 수 있는 메시지만
  if p_reply_to is not null
     and (not exists (select 1 from public.messages where id = p_reply_to and conversation_id = v_conv)
          or not private.can_see_message(p_reply_to, v_me)) then
    raise exception 'invalid_reply' using errcode = 'P0001';
  end if;
  insert into public.messages (conversation_id, sender_id, body, content, created_at, reply_to) values (v_conv, v_me, v_body, p_content, v_at, p_reply_to);
  update public.conversations
     set last_message_at = v_at,
         last_message = left(regexp_replace(v_body, '\s+', ' ', 'g'), 120),
         last_sender = v_me,
         a_read_at = case when v_me = v_a then v_at else a_read_at end,
         b_read_at = case when v_me = v_b then v_at else b_read_at end
   where id = v_conv;
  return v_conv;
end;
$function$;

CREATE OR REPLACE FUNCTION private.on_message_release_media()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_base text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
  v_media text := v_base || 'message-media/';
  v_files text := v_base || 'message-files/';
begin
  if old.content is null then
    return null;
  end if;
  perform private.enqueue_storage_deletion('message-media', array(
    select distinct substr(s #>> '{}', char_length(v_media) + 1)
      from (
        select x from jsonb_path_query(old.content, 'strict $.** ? (@.type == "image").attrs.src') x
        union all
        select x from jsonb_path_query(old.content, 'lax $.** ? (@.type == "gallery").attrs.images.src') x
      ) q (s)
     where left(s #>> '{}', char_length(v_media)) = v_media
  ));
  perform private.enqueue_storage_deletion('message-files', array(
    select substr(s #>> '{}', char_length(v_files) + 1)
      from jsonb_path_query(old.content, 'strict $.** ? (@.type == "file").attrs.src') s
     where left(s #>> '{}', char_length(v_files)) = v_files
  ));
  return null;
end;
$function$;
