-- ─────────────────────────────────────────────────────────────────────────────
-- 글 · 임시 저장 · 글 사진
--   · 글: 게시판에 속함 (게시판을 지우면 함께 지워짐). 읽기는 can_read_board, 쓰기는 can_write_board
--     내용은 에디터 문서(JSON). 화면은 정해진 블록으로만 그리므로 HTML 이 끼어들 수 없음
--     쓰기 · 고치기 · 지우기는 함수로만 (글쓴이 · 게시판 관리 권한)
--   · 임시 저장: 쓰는 사람만 보고 고침. 새 글은 Stack 마다 하나, 고치는 글은 글마다 하나
--   · 글 사진: post-media/<stack>/<user>/<파일> — 그 Stack 멤버가 자기 폴더에만
-- ─────────────────────────────────────────────────────────────────────────────

create table public.stack_posts (
  id            uuid primary key default gen_random_uuid(),
  stack_id      uuid not null references public.stacks (id) on delete cascade,
  board_id      uuid not null references public.stack_boards (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  number        integer not null,
  title         text not null check (char_length(title) between 1 and 150 and title = btrim(title) and title !~ '[[:cntrl:]]'),
  content       jsonb not null check (jsonb_typeof(content) = 'object' and content ->> 'type' = 'doc' and octet_length(content::text) <= 524288),
  excerpt       text not null default '' check (char_length(excerpt) <= 300 and excerpt !~ '[[:cntrl:]]'),
  has_image     boolean not null default false,
  notice        boolean not null default false,
  view_count    integer not null default 0,
  like_count    integer not null default 0,
  comment_count integer not null default 0,
  created_at    timestamptz not null default now(),
  edited_at     timestamptz,
  unique (stack_id, number)
);
create index stack_posts_board on public.stack_posts (board_id, created_at desc);
create index stack_posts_stack on public.stack_posts (stack_id, created_at desc);
create index stack_posts_author on public.stack_posts (author_id, stack_id, created_at desc);
create index stack_posts_popular on public.stack_posts (stack_id, like_count desc, view_count desc, created_at desc);

grant select on public.stack_posts to anon, authenticated;
create policy "글: 읽을 수 있는 게시판의 글만" on public.stack_posts for select to anon, authenticated
  using (public.can_read_board(board_id));

create table public.stack_post_drafts (
  id         uuid primary key default gen_random_uuid(),
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  post_id    uuid references public.stack_posts (id) on delete cascade,
  board_id   uuid references public.stack_boards (id) on delete set null,
  title      text not null default '' check (char_length(title) <= 150 and title !~ '[[:cntrl:]]'),
  content    jsonb not null default '{"type": "doc", "content": []}'::jsonb
             check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 524288),
  updated_at timestamptz not null default now()
);
create unique index stack_post_drafts_new on public.stack_post_drafts (user_id, stack_id) where post_id is null;
create unique index stack_post_drafts_edit on public.stack_post_drafts (user_id, post_id) where post_id is not null;

grant select on public.stack_post_drafts to authenticated;
create policy "임시 저장: 내 것만" on public.stack_post_drafts for select to authenticated
  using (user_id = (select auth.uid()));

-- 문서 안 링크 · 사진 주소 검사 (javascript: 같은 주소 막기)
create function private.post_content_ok(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object' and p ->> 'type' = 'doc'
     and octet_length(p::text) <= 524288
     and p::text !~* '"(href|src)"\s*:\s*"\s*(javascript|data|vbscript|file):';
$$;

-- ── 임시 저장 ─────────────────────────────────────────────────────────────
create function public.save_post_draft(p_stack uuid, p_post uuid, p_board uuid, p_title text, p_content jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_title text := left(btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:]]+', ' ', 'g')), 150);
  v_at    timestamptz := now();
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if not private.post_content_ok(p_content) then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;
  if p_board is not null and not exists (select 1 from public.stack_boards where id = p_board and stack_id = p_stack) then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;
  if p_post is null then
    insert into public.stack_post_drafts (stack_id, user_id, board_id, title, content, updated_at)
    values (p_stack, v_uid, p_board, v_title, p_content, v_at)
    on conflict (user_id, stack_id) where post_id is null
    do update set board_id = excluded.board_id, title = excluded.title, content = excluded.content, updated_at = v_at;
  else
    if not exists (select 1 from public.stack_posts where id = p_post and stack_id = p_stack and author_id = v_uid) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    insert into public.stack_post_drafts (stack_id, user_id, post_id, board_id, title, content, updated_at)
    values (p_stack, v_uid, p_post, p_board, v_title, p_content, v_at)
    on conflict (user_id, post_id) where post_id is not null
    do update set board_id = excluded.board_id, title = excluded.title, content = excluded.content, updated_at = v_at;
  end if;
  return v_at;
end;
$$;

create function public.discard_post_draft(p_stack uuid, p_post uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.stack_post_drafts
   where user_id = (select auth.uid()) and stack_id = p_stack and post_id is not distinct from p_post;
$$;

-- ── 올리기 · 고치기 ───────────────────────────────────────────────────────
-- 새 글: p_post null → {id, number}. 고치기: 글쓴이만 (게시판을 옮기면 옮길 게시판에 쓸 수 있어야 함)
create function public.publish_post(
  p_stack uuid, p_board uuid, p_title text, p_content jsonb, p_excerpt text, p_has_image boolean, p_post uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_title   text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_excerpt text := left(btrim(regexp_replace(coalesce(p_excerpt, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 300);
  v_post    public.stack_posts;
  v_number  integer;
  v_id      uuid;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_boards where id = p_board and stack_id = p_stack) then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;
  if char_length(v_title) not between 1 and 150 or v_title ~ '[[:cntrl:]]' then
    raise exception 'invalid_title' using errcode = 'P0001';
  end if;
  if not private.post_content_ok(p_content) then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;

  if p_post is null then
    if not public.can_write_board(p_board) then
      raise exception 'cannot_write' using errcode = '42501';
    end if;
    -- 글 번호: Stack 마다 1부터 (같은 Stack 에 동시에 올려도 겹치지 않게 잠금)
    perform 1 from public.stacks where id = p_stack for update;
    select coalesce(max(number), 0) + 1 into v_number from public.stack_posts where stack_id = p_stack;
    insert into public.stack_posts (stack_id, board_id, author_id, number, title, content, excerpt, has_image)
    values (p_stack, p_board, v_uid, v_number, v_title, p_content, v_excerpt, coalesce(p_has_image, false))
    returning id into v_id;
    delete from public.stack_post_drafts where user_id = v_uid and stack_id = p_stack and post_id is null;
    return jsonb_build_object('id', v_id, 'number', v_number);
  end if;

  select * into v_post from public.stack_posts where id = p_post and stack_id = p_stack;
  if v_post.id is null or v_post.author_id <> v_uid then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_post.board_id <> p_board and not public.can_write_board(p_board) then
    raise exception 'cannot_write' using errcode = '42501';
  end if;
  update public.stack_posts
     set board_id = p_board, title = v_title, content = p_content, excerpt = v_excerpt,
         has_image = coalesce(p_has_image, false), edited_at = now()
   where id = p_post;
  delete from public.stack_post_drafts where user_id = v_uid and post_id = p_post;
  return jsonb_build_object('id', v_post.id, 'number', v_post.number);
end;
$$;

-- 지우기: 글쓴이 · 게시판 관리 권한
create function public.delete_post(p_post uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.stack_posts;
begin
  select * into v_post from public.stack_posts where id = p_post;
  if v_post.id is null then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if not public.is_account_active()
     or (v_post.author_id <> (select auth.uid()) and not public.has_stack_permission(v_post.stack_id, 'manage_boards')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.stack_posts where id = p_post;
end;
$$;

-- 조회수 (읽을 수 있는 글만 · 화면에서 한 번만 보냄)
create function public.record_post_view(p_post uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.stack_posts set view_count = view_count + 1
   where id = p_post and public.can_read_board(board_id);
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_post_draft(uuid, uuid, uuid, text, jsonb)', 'public.discard_post_draft(uuid, uuid)',
    'public.publish_post(uuid, uuid, text, jsonb, text, boolean, uuid)', 'public.delete_post(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.record_post_view(uuid) from public;
grant execute on function public.record_post_view(uuid) to anon, authenticated;
revoke all on function private.post_content_ok(jsonb) from public, anon, authenticated;

-- ── 글 사진 ───────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', true, 31457280, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

-- <stack>/<user>/<파일>: 그 Stack 멤버가 자기 폴더에만
create function private.can_upload_post_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (storage.foldername(p_name))[2] = (select auth.uid())::text
     and exists (
       select 1 from public.stack_members m
         join public.stacks s on s.id = m.stack_id and s.deletion_scheduled_for is null
        where m.user_id = (select auth.uid())
          and m.stack_id::text = (storage.foldername(p_name))[1]);
$$;
grant execute on function private.can_upload_post_media(text) to authenticated;

create policy "글 사진: 멤버가 자기 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and public.is_account_active() and private.can_upload_post_media(name));

-- 다른 사람 화면에도 바로 (새 글 · 고친 글 · 지운 글)
alter publication supabase_realtime add table public.stack_posts;
