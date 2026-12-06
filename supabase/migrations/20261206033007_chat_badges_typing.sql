-- Stack 채팅방: 이름 옆 배지 · 작성 중
-- · stack_chat_people(stack, users): 그 Stack 멤버에게만, 고른 사람들의 역할(소유자 · 운영진 · 멤버) · 클래스 id
--   (멤버 목록은 본인 것만 보이는 정책이라 함수로. 클래스 이름 · 색은 원래 누구나 봄)
-- · 작성 중: 비공개 방송 채널 "chat-typing:<채팅방 id>" — 그 방을 읽을 수 있는 사람만 듣고, 쓸 수 있는 사람만 보냄

create function public.stack_chat_people(p_stack uuid, p_users uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = (select auth.uid())) then '[]'::jsonb
    else coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.user_id,
               'role', m.role,
               'classes', coalesce((select jsonb_agg(mc.class_id) from public.stack_member_classes mc where mc.stack_id = p_stack and mc.user_id = m.user_id), '[]'::jsonb)))
        from public.stack_members m
       where m.stack_id = p_stack and m.user_id = any (p_users[1:200])
    ), '[]'::jsonb)
  end;
$$;
revoke all on function public.stack_chat_people(uuid, uuid[]) from public, anon;
grant execute on function public.stack_chat_people(uuid, uuid[]) to authenticated;

-- "chat-typing:<uuid>" → 채팅방 id (모양이 다르면 null)
create function public.chat_typing_board(p_topic text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when p_topic ~ '^chat-typing:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then substr(p_topic, 13)::uuid end;
$$;
revoke all on function public.chat_typing_board(text) from public, anon;
grant execute on function public.chat_typing_board(text) to authenticated;

create policy "채팅방 작성 중: 읽을 수 있는 사람만 듣기" on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and coalesce((select b.kind = 'chat' and public.can_read_board(b.id) from public.stack_boards b where b.id = public.chat_typing_board((select realtime.topic()))), false)
  );
create policy "채팅방 작성 중: 쓸 수 있는 사람만 보내기" on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and coalesce((select b.kind = 'chat' and public.can_write_board(b.id) from public.stack_boards b where b.id = public.chat_typing_board((select realtime.topic()))), false)
  );
