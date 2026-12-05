-- 파일 블록: 글 · 댓글 · 메시지에 파일 첨부 (문서 · 압축 · 소리 · 영상 · 사진 원본)
-- · 글 · 댓글 파일: post-files 버킷 "<stack>/<uid>/<uuid>.<확장자>" (글 사진과 같은 규칙: 그 Stack 멤버가 자기 폴더에만)
-- · 메시지 파일: message-files 버킷 "<uid>/<uuid>.<확장자>" (보낸 사람 폴더)
-- · 25MB · 정해진 확장자만 (웹 페이지 · SVG · 실행 파일 같은 것은 못 올림). 원래 파일 이름은 블록 속성에만 (내려받을 때 ?download=이름)
-- · 보내기에서 파일 주소도 보낸 사람 폴더인지 확인, 메시지가 지워지면 · 탈퇴하면 파일도 삭제 목록으로

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select b, b, true, 26214400, array[
  'application/pdf', 'text/plain', 'text/markdown', 'text/csv', 'application/json', 'application/rtf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet', 'application/vnd.oasis.opendocument.presentation',
  'application/epub+zip', 'application/zip', 'application/x-7z-compressed', 'application/vnd.rar', 'application/gzip', 'application/x-tar',
  'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg', 'audio/flac',
  'video/mp4', 'video/quicktime', 'video/webm',
  'image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'application/octet-stream'
]
from unnest(array['post-files', 'message-files']) b
on conflict (id) do nothing;

create policy "글 파일: 멤버가 자기 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-files' and public.is_account_active() and public.can_upload_post_media(name)
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|txt|md|csv|json|rtf|doc|docx|xls|xlsx|ppt|pptx|hwp|hwpx|odt|ods|odp|epub|zip|7z|rar|gz|tar|mp3|wav|m4a|ogg|flac|mp4|mov|webm|png|jpg|gif|webp)$');

create policy "메시지 파일: 내 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'message-files' and public.is_account_active()
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|txt|md|csv|json|rtf|doc|docx|xls|xlsx|ppt|pptx|hwp|hwpx|odt|ods|odp|epub|zip|7z|rar|gz|tar|mp3|wav|m4a|ogg|flac|mp4|mov|webm|png|jpg|gif|webp)$');
create policy "메시지 파일: 내 것 보기"
  on storage.objects for select to authenticated
  using (bucket_id = 'message-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "메시지 파일: 내 것 지우기"
  on storage.objects for delete to authenticated
  using (bucket_id = 'message-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 보내기: 사진과 같이 파일도 보낸 사람 폴더의 메시지 파일만
create or replace function public.send_message(p_to uuid, p_body text, p_content jsonb default null)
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
      select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image").attrs.src') s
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

  insert into public.messages (conversation_id, sender_id, body, content, created_at) values (v_conv, v_me, v_body, p_content, v_at);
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

-- 메시지가 지워지면 그 메시지의 사진 · 파일도 정리
create or replace function private.on_message_release_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
  v_media text := v_base || 'message-media/';
  v_files text := v_base || 'message-files/';
begin
  if old.content is null then
    return null;
  end if;
  perform private.enqueue_storage_deletion('message-media', array(
    select substr(s #>> '{}', char_length(v_media) + 1)
      from jsonb_path_query(old.content, 'strict $.** ? (@.type == "image").attrs.src') s
     where left(s #>> '{}', char_length(v_media)) = v_media
  ));
  perform private.enqueue_storage_deletion('message-files', array(
    select substr(s #>> '{}', char_length(v_files) + 1)
      from jsonb_path_query(old.content, 'strict $.** ? (@.type == "file").attrs.src') s
     where left(s #>> '{}', char_length(v_files)) = v_files
  ));
  return null;
end;
$$;

-- 탈퇴: 그 사람이 올린 메시지 파일도
create or replace function private.delete_accounts(p_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  perform private.enqueue_storage_deletion('avatars', array(
    select o.name from storage.objects o
     where o.bucket_id = 'avatars'
       and (o.owner_id = any (select unnest(p_ids)::text)
            or (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text))
  ));
  perform private.enqueue_storage_deletion('stack-logos', array(
    select o.name from storage.objects o
     where o.bucket_id = 'stack-logos'
       and (o.owner_id = any (select unnest(p_ids)::text)
            or (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text))
       and not exists (
         select 1 from public.stacks s
          where s.logo_path = o.name and s.owner_id <> all (p_ids)
       )
  ));
  perform private.enqueue_storage_deletion('message-media', array(
    select o.name from storage.objects o
     where o.bucket_id = 'message-media' and (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text)
  ));
  perform private.enqueue_storage_deletion('message-files', array(
    select o.name from storage.objects o
     where o.bucket_id = 'message-files' and (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text)
  ));
  perform private.enqueue_storage_deletion('profile-banners', array(
    select o.name from storage.objects o
     where o.bucket_id = 'profile-banners' and (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text)
  ));
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  perform private.process_storage_deletions();
  return v_count;
end;
$function$;

-- 삭제 목록: 파일 확장자도 받음 (예전엔 사진 확장자만 받아서 파일은 조용히 빠졌음)
create or replace function private.enqueue_storage_deletion(p_bucket text, p_names text[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.storage_deletion_queue (bucket_id, name)
  select p_bucket, n
    from unnest(coalesce(p_names, '{}')) as n
   where n ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|gif|png|avif|pdf|txt|md|csv|json|rtf|doc|docx|xls|xlsx|ppt|pptx|hwp|hwpx|odt|ods|odp|epub|zip|7z|rar|gz|tar|mp3|wav|m4a|ogg|flac|mp4|mov|webm)$'
  on conflict (bucket_id, name) do nothing;
$$;
