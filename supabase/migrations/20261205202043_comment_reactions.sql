-- 댓글 이모지 반응 (메시지와 같은 6개)
-- · 누른 것: stack_comment_reactions (나만 보임) · 개수: stack_comments.reaction_counts { "👍": 3, ... } (트리거가 맞춤 → 댓글 실시간으로 옴)
-- · 누르기는 toggle_comment_reaction 로만: 글을 읽을 수 있는 멤버 · 지우거나 가린 댓글은 안 됨 · 삭제 예정 Stack 은 안 됨

alter table public.stack_comments
  add column reaction_counts jsonb not null default '{}'::jsonb check (jsonb_typeof(reaction_counts) = 'object');

create table public.stack_comment_reactions (
  comment_id uuid not null references public.stack_comments (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  emoji      text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id, emoji)
);
create index stack_comment_reactions_user on public.stack_comment_reactions (user_id);

grant select on public.stack_comment_reactions to authenticated;
create policy "댓글 반응: 내가 누른 것만" on public.stack_comment_reactions for select to authenticated
  using (user_id = (select auth.uid()));

-- 개수 맞추기 (그 댓글 하나, 0 인 이모지는 뺌)
create function private.recount_comment_reactions(p_comment uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.stack_comments c
     set reaction_counts = coalesce((
           select jsonb_object_agg(emoji, n)
             from (select emoji, count(*)::int as n from public.stack_comment_reactions where comment_id = p_comment group by emoji) x
         ), '{}'::jsonb)
   where c.id = p_comment;
$$;
revoke all on function private.recount_comment_reactions(uuid) from public, anon, authenticated;

-- 탈퇴 등으로 누른 것이 지워지면 개수도 (댓글째 지워질 때는 셀 필요 없음)
create function private.on_comment_reactions_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  for v in select distinct o.comment_id from old_rows o where exists (select 1 from public.stack_comments c where c.id = o.comment_id) loop
    perform private.recount_comment_reactions(v);
  end loop;
  return null;
end;
$$;
revoke all on function private.on_comment_reactions_deleted() from public, anon, authenticated;
create trigger stack_comment_reactions_deleted after delete on public.stack_comment_reactions
  referencing old table as old_rows
  for each statement execute function private.on_comment_reactions_deleted();

create function public.toggle_comment_reaction(p_comment uuid, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_c   public.stack_comments;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_emoji is null or p_emoji not in ('👍', '❤️', '😂', '😮', '😢', '🙏') then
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
    insert into public.stack_comment_reactions (comment_id, user_id, emoji) values (p_comment, v_uid, p_emoji);
  end if;
  perform private.recount_comment_reactions(p_comment);
  return jsonb_build_object(
    'counts', (select reaction_counts from public.stack_comments where id = p_comment),
    'mine', coalesce((select jsonb_agg(emoji) from public.stack_comment_reactions where comment_id = p_comment and user_id = v_uid), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.toggle_comment_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_comment_reaction(uuid, text) to authenticated;
