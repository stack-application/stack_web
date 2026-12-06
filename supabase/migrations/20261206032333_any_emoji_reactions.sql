-- 반응: 정해진 6개 대신 모든 이모지 (메시지 · 댓글)
-- · private.is_reaction_emoji: 이모지 하나 (그림 문자 · 기호 범위로 시작, 이모지 구성 문자만 — 피부색 · ZWJ · 깃발 · 숫자 키캡 포함, 16글자까지)
-- · 한 메시지 · 댓글에 반응 종류는 20가지까지 (too_many_reactions)
-- · 메시지 반응 크기 한도 2000 → 8000 바이트 (종류가 늘어서)

create function private.is_reaction_emoji(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and char_length(p) between 1 and 16
     and p ~ '^(?:[\u00a9\u00ae\u2000-\u2bff\u3030\u303d\u3297\u3299\U0001F000-\U0001FAFF\u200d\ufe0f\u20e3\U000E0020-\U000E007F]|[#*0-9])+$'
     and p ~ '[\u00a9\u00ae\u2000-\u2bff\u3030\u303d\u3297\u3299\U0001F000-\U0001FAFF\u20e3]'
$$;
revoke all on function private.is_reaction_emoji(text) from public, anon, authenticated;

alter table public.stack_comment_reactions drop constraint stack_comment_reactions_emoji_check;
alter table public.stack_comment_reactions add constraint stack_comment_reactions_emoji_check check (private.is_reaction_emoji(emoji));
alter table public.messages drop constraint messages_reactions_check;
alter table public.messages add constraint messages_reactions_check check (jsonb_typeof(reactions) = 'object' and octet_length(reactions::text) <= 8000);

CREATE OR REPLACE FUNCTION public.toggle_message_reaction(p_message uuid, p_emoji text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not private.is_reaction_emoji(p_emoji) then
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

  -- 반응 종류는 한 메시지에 20가지까지
  if not (m.reactions ? p_emoji) and (select count(*) from jsonb_object_keys(m.reactions)) >= 20 then
    raise exception 'too_many_reactions' using errcode = 'P0001';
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
$function$;

CREATE OR REPLACE FUNCTION public.toggle_comment_reaction(p_comment uuid, p_emoji text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_c   public.stack_comments;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.is_reaction_emoji(p_emoji) then
    raise exception 'invalid_reaction' using errcode = 'P0001';
  end if;
  select * into v_c from public.stack_comments where id = p_comment;
  if v_c.id is null or v_c.deleted or v_c.hidden
     or not exists (select 1 from public.stack_posts p where p.id = v_c.post_id and p.hidden_at is null and public.can_read_board(p.board_id)) then
    raise exception 'comment_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_c.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = v_c.stack_id and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  delete from public.stack_comment_reactions where comment_id = p_comment and user_id = v_uid and emoji = p_emoji;
  if not found then
    -- 반응 종류는 한 댓글에 20가지까지
    if not exists (select 1 from public.stack_comment_reactions where comment_id = p_comment and emoji = p_emoji)
       and (select count(distinct emoji) from public.stack_comment_reactions where comment_id = p_comment) >= 20 then
      raise exception 'too_many_reactions' using errcode = 'P0001';
    end if;
    insert into public.stack_comment_reactions (comment_id, user_id, emoji) values (p_comment, v_uid, p_emoji);
  end if;
  perform private.recount_comment_reactions(p_comment);
  return jsonb_build_object(
    'counts', (select reaction_counts from public.stack_comments where id = p_comment),
    'mine', coalesce((select jsonb_agg(emoji) from public.stack_comment_reactions where comment_id = p_comment and user_id = v_uid), '[]'::jsonb)
  );
end;
$function$;
