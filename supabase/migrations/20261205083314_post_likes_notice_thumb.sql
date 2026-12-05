-- 글 좋아요 · 공지 고정 · 대표 사진(갤러리 보기)
--   · 좋아요: 누가 눌렀는지는 본인 것만 보임. 개수는 stack_posts.like_count (트리거가 맞춤)
--     누르기 · 취소는 toggle_post_like 로만: 그 Stack 멤버 · 동의한 활성 계정 · 읽을 수 있는 글 · 삭제 유예가 아닌 Stack
--   · 공지: set_post_notice 로만 (게시판 관리 권한). 목록 맨 위에 고정됨
--   · 대표 사진(thumb_path): 글 내용의 첫 사진 (우리 저장소 post-media 사진만). 글을 쓰거나 고칠 때 트리거가 채움

-- ── 좋아요 ────────────────────────────────────────────────────────────────
create table public.stack_post_likes (
  post_id    uuid not null references public.stack_posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index stack_post_likes_user on public.stack_post_likes (user_id);

grant select on public.stack_post_likes to authenticated;
create policy "글 좋아요: 내 것만" on public.stack_post_likes for select to authenticated
  using (user_id = (select auth.uid()));

create function private.on_post_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.stack_posts set like_count = like_count + 1 where id = new.post_id;
    return new;
  end if;
  update public.stack_posts set like_count = greatest(like_count - 1, 0) where id = old.post_id;
  return old;
end;
$$;
revoke all on function private.on_post_like() from public, anon, authenticated;
create trigger stack_post_likes_count after insert or delete on public.stack_post_likes
  for each row execute function private.on_post_like();

-- 누르기 / 취소 (지금 상태를 바꿈) → { liked, count }
create function public.toggle_post_like(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_p     public.stack_posts;
  v_liked boolean;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_p from public.stack_posts where id = p_post;
  if v_p.id is null or not public.can_read_board(v_p.board_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_p.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = v_p.stack_id and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  delete from public.stack_post_likes where post_id = p_post and user_id = v_uid;
  if found then
    v_liked := false;
  else
    insert into public.stack_post_likes (post_id, user_id) values (p_post, v_uid);
    v_liked := true;
  end if;
  return jsonb_build_object('liked', v_liked, 'count', (select like_count from public.stack_posts where id = p_post));
end;
$$;
revoke all on function public.toggle_post_like(uuid) from public, anon;
grant execute on function public.toggle_post_like(uuid) to authenticated;

-- ── 공지 ──────────────────────────────────────────────────────────────────
create index stack_posts_notices on public.stack_posts (board_id, created_at desc) where notice;
create index stack_posts_stack_notices on public.stack_posts (stack_id, created_at desc) where notice;

create function public.set_post_notice(p_post uuid, p_notice boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.stack_posts;
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_p from public.stack_posts where id = p_post;
  if v_p.id is null then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_p.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not public.has_stack_permission(v_p.stack_id, 'manage_boards') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.stack_posts set notice = coalesce(p_notice, false) where id = p_post;
end;
$$;
revoke all on function public.set_post_notice(uuid, boolean) from public, anon;
grant execute on function public.set_post_notice(uuid, boolean) to authenticated;

-- ── 대표 사진 ─────────────────────────────────────────────────────────────
alter table public.stack_posts
  add column thumb_path text check (thumb_path is null or thumb_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$');

-- 글 내용의 첫 사진 → post-media 안의 경로 (우리 저장소 사진이 아니면 없음)
create function private.post_thumb(p_content jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_src    text;
  v_prefix text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/post-media/';
  v_path   text;
begin
  for v_src in
    select x #>> '{}' from jsonb_path_query(p_content, 'lax $.** ? (@.type == "image").attrs.src') x limit 5
  loop
    if v_src like v_prefix || '%' then
      v_path := substr(v_src, char_length(v_prefix) + 1);
      if v_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then
        return v_path;
      end if;
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function private.post_thumb(jsonb) from public, anon, authenticated;

create function private.on_post_thumb()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.thumb_path := private.post_thumb(new.content);
  return new;
end;
$$;
revoke all on function private.on_post_thumb() from public, anon, authenticated;
create trigger stack_posts_thumb before insert or update of content on public.stack_posts
  for each row execute function private.on_post_thumb();

update public.stack_posts set thumb_path = private.post_thumb(content) where has_image;
