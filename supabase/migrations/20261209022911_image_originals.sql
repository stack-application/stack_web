-- 사진 원본 보관: 크게 보기에서 '원본 내려받기' 로 올렸던 그대로 받게
-- · 올릴 때 보여 줄 사진(긴 변 2400px webp)과 함께 원본 파일도 같은 폴더에 올리고, 사진 블록 attrs.original
--   (갤러리는 images[].original) 에 그 주소를 둠. GIF 는 보여 줄 사진이 곧 원본이라 따로 없음
-- · 글 · 댓글 · 홈 · 채팅 사진(post-media)은 정리 함수가 내용 어디든 주소를 찾으므로 그대로 보관 · 정리됨
-- · 메시지 · 채팅 검사(send_message · message_content_ok · send_stack_chat · edit_stack_chat): 원본도 내 폴더 것만
-- · 메시지 사진 정리(doc_media_srcs · on_message_release_media): 원본도 함께
-- · 원본은 클 수 있어 메시지 사진도 30MB 까지, avif 원본도 받음
-- (함수들은 지금 정의 그대로에서 사진 찾는 곳만 더함)

update storage.buckets
   set file_size_limit = 31457280,
       allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'image/gif', 'image/avif']
 where id in ('post-media', 'message-media');

drop policy "메시지 사진: 내 폴더에 올리기" on storage.objects;
create policy "메시지 사진: 내 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'message-media' and public.is_account_active()
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif|avif)$');

-- send_stack_chat(uuid,text,jsonb,uuid)
CREATE OR REPLACE FUNCTION public.send_stack_chat(p_board uuid, p_body text, p_content jsonb DEFAULT NULL::jsonb, p_reply_to uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid   uuid := (select auth.uid());
  b       public.stack_boards;
  v_body  text := btrim(coalesce(p_body, ''));
  v_base  text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into b from public.stack_boards where id = p_board;
  if b.id is null or b.kind <> 'chat' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not coalesce(public.can_write_board(p_board), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_body) > 4000 or v_body ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' or (v_body = '' and p_content is null) then
    raise exception 'invalid_message' using errcode = 'P0001';
  end if;
  if p_content is not null then
    if jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 100000 then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
    if exists (
      select 1
        from (
          select x from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image").attrs.src') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.src') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "image").attrs.original ? (@ != null)') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.original ? (@ != null)') x
        ) q (s)
       where s #>> '{}' is null
          or left(s #>> '{}', char_length(v_base || 'post-media/' || b.stack_id::text || '/' || v_uid::text || '/'))
             <> v_base || 'post-media/' || b.stack_id::text || '/' || v_uid::text || '/'
    ) or exists (
      select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "file").attrs.src') s
       where s #>> '{}' is null
          or left(s #>> '{}', char_length(v_base || 'post-files/' || b.stack_id::text || '/' || v_uid::text || '/'))
             <> v_base || 'post-files/' || b.stack_id::text || '/' || v_uid::text || '/'
    ) then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
  end if;
  if p_reply_to is not null
     and not exists (select 1 from public.stack_chat_messages where id = p_reply_to and board_id = p_board and deleted_at is null) then
    raise exception 'invalid_reply' using errcode = 'P0001';
  end if;
  -- 너무 빨리 많이 보내지 않게
  if (select count(*) from public.stack_chat_messages where author_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.stack_chat_messages (stack_id, board_id, author_id, body, content, reply_to)
  values (b.stack_id, p_board, v_uid, v_body, p_content, p_reply_to)
  returning id into v_id;
  return v_id;
end;
$function$
;

-- private.doc_media_srcs(jsonb)
CREATE OR REPLACE FUNCTION private.doc_media_srcs(p jsonb)
 RETURNS SETOF text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select s #>> '{}' from jsonb_path_query(p, 'strict $.** ? (@.type == "image" || @.type == "file").attrs.src') s
  union all
  select s #>> '{}' from jsonb_path_query(p, 'lax $.** ? (@.type == "gallery").attrs.images.src') s
  union all
  select s #>> '{}' from jsonb_path_query(p, 'lax $.** ? (@.type == "image").attrs.original ? (@ != null)') s
  union all
  select s #>> '{}' from jsonb_path_query(p, 'lax $.** ? (@.type == "gallery").attrs.images.original ? (@ != null)') s
$function$
;

-- private.message_content_ok(jsonb,uuid)
CREATE OR REPLACE FUNCTION private.message_content_ok(p jsonb, p_me uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with b as (select (select value from private.config where key = 'project_url') || '/storage/v1/object/public/' as base)
  select p is null or (
    jsonb_typeof(p) = 'object' and p ->> 'type' = 'doc' and octet_length(p::text) <= 100000
    and not exists (
      select 1 from b, jsonb_path_query(p, 'strict $.** ? (@.type == "image").attrs.src') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(b.base || 'message-media/' || p_me::text || '/')) <> b.base || 'message-media/' || p_me::text || '/'
    )
    and not exists (
      select 1 from b, jsonb_path_query(p, 'lax $.** ? (@.type == "gallery").attrs.images.src') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(b.base || 'message-media/' || p_me::text || '/')) <> b.base || 'message-media/' || p_me::text || '/'
    )
    and not exists (
      select 1 from b, jsonb_path_query(p, 'lax $.** ? (@.type == "image").attrs.original ? (@ != null)') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(b.base || 'message-media/' || p_me::text || '/')) <> b.base || 'message-media/' || p_me::text || '/'
    )
    and not exists (
      select 1 from b, jsonb_path_query(p, 'lax $.** ? (@.type == "gallery").attrs.images.original ? (@ != null)') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(b.base || 'message-media/' || p_me::text || '/')) <> b.base || 'message-media/' || p_me::text || '/'
    )
    and not exists (
      select 1 from b, jsonb_path_query(p, 'strict $.** ? (@.type == "file").attrs.src') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(b.base || 'message-files/' || p_me::text || '/')) <> b.base || 'message-files/' || p_me::text || '/'
    )
  )
$function$
;

-- edit_stack_chat(uuid,text,jsonb)
CREATE OR REPLACE FUNCTION public.edit_stack_chat(p_id uuid, p_body text, p_content jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid  uuid := (select auth.uid());
  m      public.stack_chat_messages;
  v_body text := btrim(coalesce(p_body, ''));
  v_base text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into m from public.stack_chat_messages where id = p_id for update;
  if m.id is null or m.author_id <> v_uid or m.deleted_at is not null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not coalesce(public.can_write_board(m.board_id), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_body) > 4000 or v_body ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' or (v_body = '' and p_content is null) then
    raise exception 'invalid_message' using errcode = 'P0001';
  end if;
  if p_content is not null then
    if jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 100000 then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
    if exists (
      select 1
        from (
          select x from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image").attrs.src') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.src') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "image").attrs.original ? (@ != null)') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.original ? (@ != null)') x
        ) q (s)
       where s #>> '{}' is null
          or left(s #>> '{}', char_length(v_base || 'post-media/' || m.stack_id::text || '/' || v_uid::text || '/'))
             <> v_base || 'post-media/' || m.stack_id::text || '/' || v_uid::text || '/'
    ) or exists (
      select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "file").attrs.src') s
       where s #>> '{}' is null
          or left(s #>> '{}', char_length(v_base || 'post-files/' || m.stack_id::text || '/' || v_uid::text || '/'))
             <> v_base || 'post-files/' || m.stack_id::text || '/' || v_uid::text || '/'
    ) then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
  end if;
  update public.stack_chat_messages set body = v_body, content = p_content, edited_at = now() where id = p_id;
end;
$function$
;

-- send_message(uuid,text,jsonb,uuid)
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
        union all
        select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "image").attrs.original ? (@ != null)') x
        union all
        select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.original ? (@ != null)') x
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
$function$
;

-- private.on_message_release_media()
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
        union all
        select x from jsonb_path_query(old.content, 'lax $.** ? (@.type == "image").attrs.original ? (@ != null)') x
        union all
        select x from jsonb_path_query(old.content, 'lax $.** ? (@.type == "gallery").attrs.images.original ? (@ != null)') x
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
$function$
;
