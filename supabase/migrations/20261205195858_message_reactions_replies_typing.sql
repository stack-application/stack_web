-- 메시지: 이모지 반응 · 답장 · 입력 중 표시
-- · 반응: messages.reactions = { "👍": [uid, ...] } (정해진 6개만, 대화한 두 사람만). toggle_message_reaction 으로만
--   메시지 줄을 고치므로 실시간은 메시지 UPDATE 로 옴 (읽기 정책을 거침)
-- · 답장: messages.reply_to (같은 대화 · 보내는 사람이 볼 수 있는 메시지만). 원래 메시지가 지워지면 비워짐
-- · 입력 중: 실시간 방송 채널 "typing:<대화 id>" — 비공개 채널, 그 대화의 두 사람만 듣고 보냄 (서로 차단했으면 안 됨)

alter table public.messages
  add column reactions jsonb not null default '{}'::jsonb check (jsonb_typeof(reactions) = 'object' and octet_length(reactions::text) <= 2000),
  add column reply_to uuid references public.messages (id) on delete set null;
create index messages_reply_to on public.messages (reply_to) where reply_to is not null;

-- 대화에서 내가 이 메시지를 볼 수 있는지 (두 사람 중 하나 · 내가 지운 때 이후)
create function private.can_see_message(p_message uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.messages m
      join public.conversations c on c.id = m.conversation_id
     where m.id = p_message
       and ((c.user_a = p_user and m.created_at > coalesce(c.a_cleared_at, '-infinity'))
         or (c.user_b = p_user and m.created_at > coalesce(c.b_cleared_at, '-infinity')))
  );
$$;
revoke all on function private.can_see_message(uuid, uuid) from public, anon, authenticated;

create function public.toggle_message_reaction(p_message uuid, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := (select auth.uid());
  m      public.messages;
  c      public.conversations;
  v_list jsonb;
  v_next jsonb;
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_emoji is null or p_emoji not in ('👍', '❤️', '😂', '😮', '😢', '🙏') then
    raise exception 'invalid_reaction' using errcode = 'P0001';
  end if;
  if not private.can_see_message(p_message, v_me) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into m from public.messages where id = p_message for update;
  select * into c from public.conversations where id = m.conversation_id;
  if exists (select 1 from public.user_blocks where (blocker = c.user_a and blocked = c.user_b) or (blocker = c.user_b and blocked = c.user_a)) then
    raise exception 'blocked' using errcode = 'P0001';
  end if;

  v_list := coalesce(m.reactions -> p_emoji, '[]'::jsonb);
  if v_list ? v_me::text then
    v_list := (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements_text(v_list) x where x <> v_me::text);
  else
    v_list := v_list || to_jsonb(v_me::text);
  end if;
  v_next := case when jsonb_array_length(v_list) = 0 then m.reactions - p_emoji else jsonb_set(m.reactions, array[p_emoji], v_list) end;
  update public.messages set reactions = v_next where id = p_message;
  return v_next;
end;
$$;
revoke all on function public.toggle_message_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_message_reaction(uuid, text) to authenticated;

-- 보내기: 답장할 메시지(선택)
drop function public.send_message(uuid, text, jsonb);
create function public.send_message(p_to uuid, p_body text, p_content jsonb default null, p_reply_to uuid default null)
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
revoke all on function public.send_message(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.send_message(uuid, text, jsonb, uuid) to authenticated;

-- ── 입력 중: 비공개 방송 채널 "typing:<대화 id>" ──
create function public.can_use_typing_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
     where p_topic = 'typing:' || c.id::text
       and (select auth.uid()) in (c.user_a, c.user_b)
       and not exists (select 1 from public.user_blocks b
                        where (b.blocker = c.user_a and b.blocked = c.user_b) or (b.blocker = c.user_b and b.blocked = c.user_a))
  );
$$;
revoke all on function public.can_use_typing_topic(text) from public, anon;
grant execute on function public.can_use_typing_topic(text) to authenticated;

create policy "입력 중: 대화한 두 사람만 듣기" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_use_typing_topic((select realtime.topic())));
create policy "입력 중: 대화한 두 사람만 보내기" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'broadcast' and public.can_use_typing_topic((select realtime.topic())));
