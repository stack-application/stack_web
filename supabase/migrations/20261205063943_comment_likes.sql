-- 댓글 좋아요 (인기순 정렬에 씀)
--   · 누가 눌렀는지는 본인 것만 보임. 개수는 댓글의 like_count (트리거가 맞춤)
--   · 누르기 · 취소는 함수로만: 그 Stack 멤버 · 동의한 활성 계정 · 읽을 수 있는 글 · 지워지지 않은 댓글

alter table public.stack_comments add column like_count integer not null default 0;
create index stack_comments_popular on public.stack_comments (post_id, like_count desc, created_at) where parent_id is null;

create table public.stack_comment_likes (
  comment_id uuid not null references public.stack_comments (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index stack_comment_likes_user on public.stack_comment_likes (user_id);

grant select on public.stack_comment_likes to authenticated;
create policy "댓글 좋아요: 내 것만" on public.stack_comment_likes for select to authenticated
  using (user_id = (select auth.uid()));

create function private.on_comment_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.stack_comments set like_count = like_count + 1 where id = new.comment_id;
    return new;
  end if;
  update public.stack_comments set like_count = greatest(like_count - 1, 0) where id = old.comment_id;
  return old;
end;
$$;
create trigger stack_comment_likes_count after insert or delete on public.stack_comment_likes
  for each row execute function private.on_comment_like();
revoke all on function private.on_comment_like() from public, anon, authenticated;

-- 누르기 / 취소 (지금 상태를 바꿈) → { liked, count }
create function public.toggle_comment_like(p_comment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_c     public.stack_comments;
  v_liked boolean;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_c from public.stack_comments where id = p_comment;
  if v_c.id is null or v_c.deleted
     or not exists (select 1 from public.stack_posts p where p.id = v_c.post_id and public.can_read_board(p.board_id)) then
    raise exception 'comment_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_c.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = v_c.stack_id and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  delete from public.stack_comment_likes where comment_id = p_comment and user_id = v_uid;
  if found then
    v_liked := false;
  else
    insert into public.stack_comment_likes (comment_id, user_id) values (p_comment, v_uid);
    v_liked := true;
  end if;
  return jsonb_build_object('liked', v_liked, 'count', (select like_count from public.stack_comments where id = p_comment));
end;
$$;
revoke all on function public.toggle_comment_like(uuid) from public, anon;
grant execute on function public.toggle_comment_like(uuid) to authenticated;
