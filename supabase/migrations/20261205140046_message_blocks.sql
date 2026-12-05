-- 메시지에 블록 내용 (서식 · 목록 · 인용 · 코드 · 사진 · 링크) — 댓글과 같은 에디터
-- · messages.content: 문서(jsonb, 100KB 까지). body 는 그대로 글자 요약(목록 · 기기 알림 · 찾기용, 사진만이면 '(사진)')
-- · 사진은 message-media 버킷 "<보낸 사람 uid>/<uuid>.webp|jpg|png|gif" (10MB, 공개 주소지만 추측할 수 없는 이름)
--   보내기에서 사진 주소가 보낸 사람 폴더의 메시지 사진인지 확인. 메시지가 지워지면 · 탈퇴하면 사진도 삭제 목록으로

alter table public.messages
  add column content jsonb check (content is null or (jsonb_typeof(content) = 'object' and content ->> 'type' = 'doc' and octet_length(content::text) <= 100000));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-media', 'message-media', true, 10485760, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

create policy "메시지 사진: 내 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'message-media' and public.is_account_active()
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$');
create policy "메시지 사진: 내 것 보기"
  on storage.objects for select to authenticated
  using (bucket_id = 'message-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "메시지 사진: 내 것 지우기"
  on storage.objects for delete to authenticated
  using (bucket_id = 'message-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop function public.send_message(uuid, text);
create function public.send_message(p_to uuid, p_body text, p_content jsonb default null)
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
  v_media text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/message-media/';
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
  -- 블록 내용(선택): 문서 모양 · 크기 · 사진은 보낸 사람이 올린 메시지 사진만
  if p_content is not null then
    if jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 100000 then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image").attrs.src') s
       where s #>> '{}' is null or left(s #>> '{}', char_length(v_media || v_me::text || '/')) <> v_media || v_me::text || '/'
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
revoke all on function public.send_message(uuid, text, jsonb) from public, anon;
grant execute on function public.send_message(uuid, text, jsonb) to authenticated;

-- 메시지가 지워지면(운영자 지우기 · 탈퇴로 함께 지워짐) 그 메시지의 사진도 정리
create function private.on_message_release_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_media text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/message-media/';
begin
  if old.content is null then
    return null;
  end if;
  perform private.enqueue_storage_deletion('message-media', array(
    select substr(s #>> '{}', char_length(v_media) + 1)
      from jsonb_path_query(old.content, 'strict $.** ? (@.type == "image").attrs.src') s
     where left(s #>> '{}', char_length(v_media)) = v_media
  ));
  return null;
end;
$$;
revoke all on function private.on_message_release_media() from public, anon, authenticated;
create trigger messages_release_media after delete on public.messages for each row execute function private.on_message_release_media();

-- 탈퇴: 그 사람이 올린 메시지 사진도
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
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  perform private.process_storage_deletions();
  return v_count;
end;
$function$;
