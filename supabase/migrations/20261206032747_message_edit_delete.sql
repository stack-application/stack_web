-- 내 메시지 고치기 · 지우기 (1:1 메시지) · Stack 채팅방 메시지 고치기
-- · messages.edited_at · deleted_at, stack_chat_messages.edited_at
-- · edit_message / delete_message: 보낸 사람만. 고치며 빠진 사진 · 파일, 지운 메시지의 사진 · 파일은 저장소 정리 목록에
--   (지운 메시지는 자리만 남고 내용 · 반응이 비워짐 — 실시간 UPDATE 로 상대 화면에서도 바로)
-- · edit_stack_chat: 쓴 사람만 (지금도 그 방에 쓸 수 있을 때)

alter table public.messages add column edited_at timestamptz, add column deleted_at timestamptz;
alter table public.stack_chat_messages add column edited_at timestamptz;

-- 문서 속 사진 · 갤러리 사진 · 파일 주소
create function private.doc_media_srcs(p jsonb)
returns setof text
language sql
immutable
set search_path = ''
as $$
  select s #>> '{}' from jsonb_path_query(p, 'strict $.** ? (@.type == "image" || @.type == "file").attrs.src') s
  union all
  select s #>> '{}' from jsonb_path_query(p, 'lax $.** ? (@.type == "gallery").attrs.images.src') s
$$;
revoke all on function private.doc_media_srcs(jsonb) from public, anon, authenticated;

-- 1:1 메시지 내용 검사 (send_message 와 같은 규칙: 사진은 message-media, 파일은 message-files 의 내 폴더)
create function private.message_content_ok(p jsonb, p_me uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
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
      select 1 from b, jsonb_path_query(p, 'strict $.** ? (@.type == "file").attrs.src') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(b.base || 'message-files/' || p_me::text || '/')) <> b.base || 'message-files/' || p_me::text || '/'
    )
  )
$$;
revoke all on function private.message_content_ok(jsonb, uuid) from public, anon, authenticated;

-- old 에는 있고 new 에는 없는 메시지 사진 · 파일 → 정리 목록
create function private.release_message_media(p_old jsonb, p_new jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base  text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
  v_media text := v_base || 'message-media/';
  v_files text := v_base || 'message-files/';
begin
  perform private.enqueue_storage_deletion('message-media', array(
    select distinct substr(s, char_length(v_media) + 1) from private.doc_media_srcs(p_old) s
     where left(s, char_length(v_media)) = v_media and not exists (select 1 from private.doc_media_srcs(p_new) n where n = s)
  ));
  perform private.enqueue_storage_deletion('message-files', array(
    select distinct substr(s, char_length(v_files) + 1) from private.doc_media_srcs(p_old) s
     where left(s, char_length(v_files)) = v_files and not exists (select 1 from private.doc_media_srcs(p_new) n where n = s)
  ));
end;
$$;
revoke all on function private.release_message_media(jsonb, jsonb) from public, anon, authenticated;

create function public.edit_message(p_id uuid, p_body text, p_content jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := (select auth.uid());
  m      public.messages;
  c      public.conversations;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into m from public.messages where id = p_id for update;
  if m.id is null or m.sender_id <> v_me or m.deleted_at is not null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into c from public.conversations where id = m.conversation_id;
  if exists (select 1 from public.user_blocks where (blocker = c.user_a and blocked = c.user_b) or (blocker = c.user_b and blocked = c.user_a)) then
    raise exception 'blocked' using errcode = 'P0001';
  end if;
  if char_length(v_body) not between 1 and 2000 or not private.message_content_ok(p_content, v_me) then
    raise exception 'invalid_message' using errcode = 'P0001';
  end if;
  perform private.release_message_media(m.content, p_content);
  update public.messages set body = v_body, content = p_content, edited_at = now() where id = p_id;
end;
$$;
revoke all on function public.edit_message(uuid, text, jsonb) from public, anon;
grant execute on function public.edit_message(uuid, text, jsonb) to authenticated;

create function public.delete_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  m    public.messages;
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into m from public.messages where id = p_id for update;
  if m.id is null or m.sender_id <> v_me then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if m.deleted_at is not null then
    return;
  end if;
  perform private.release_message_media(m.content, null);
  update public.messages
     set deleted_at = now(), body = '지워진 메시지', content = null, reactions = '{}'::jsonb, edited_at = null
   where id = p_id;
end;
$$;
revoke all on function public.delete_message(uuid) from public, anon;
grant execute on function public.delete_message(uuid) to authenticated;

-- Stack 채팅방 메시지 고치기 (사진 · 파일은 그 Stack 저장소의 내 폴더 — 빠진 사진은 하루 한 번 사진 정리가 지움)
create function public.edit_stack_chat(p_id uuid, p_body text, p_content jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
revoke all on function public.edit_stack_chat(uuid, text, jsonb) from public, anon;
grant execute on function public.edit_stack_chat(uuid, text, jsonb) to authenticated;
