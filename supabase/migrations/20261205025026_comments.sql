-- ─────────────────────────────────────────────────────────────────────────────
-- 댓글
--   · 글에 다는 댓글 + 답글 (한 단계: 답글은 모두 맨 위 댓글 아래. 답글에 답하면 reply_to 로 "@이름")
--   · 읽기: 글을 읽을 수 있으면 (글의 읽기 정책을 그대로)
--   · 쓰기: 그 Stack 멤버 · 동의한 활성 계정 · 삭제 예정이 아닌 Stack. 함수로만
--   · 지우기: 쓴 사람 · 게시판 관리 권한. 답글이 달린 댓글은 "지워진 댓글" 로 남김 (답글은 그대로)
--   · 글이 지워지면(게시판 삭제 포함) 댓글도 함께 지워짐
-- ─────────────────────────────────────────────────────────────────────────────

create table public.stack_comments (
  id            uuid primary key default gen_random_uuid(),
  stack_id      uuid not null references public.stacks (id) on delete cascade,
  post_id       uuid not null references public.stack_posts (id) on delete cascade,
  -- 맨 위 댓글 (답글일 때만)
  parent_id     uuid references public.stack_comments (id) on delete cascade,
  -- 누구에게 답했는지 ("@이름")
  reply_to      uuid references public.stack_comments (id) on delete set null,
  reply_to_user uuid references public.profiles (id) on delete set null,
  author_id     uuid references public.profiles (id) on delete cascade,
  content       jsonb not null check (jsonb_typeof(content) = 'object' and content ->> 'type' = 'doc' and octet_length(content::text) <= 65536),
  excerpt       text not null default '' check (char_length(excerpt) <= 300 and excerpt !~ '[[:cntrl:]]'),
  has_image     boolean not null default false,
  deleted       boolean not null default false,
  reply_count   integer not null default 0,
  created_at    timestamptz not null default now(),
  edited_at     timestamptz
);
create index stack_comments_post on public.stack_comments (post_id, created_at);
create index stack_comments_parent on public.stack_comments (parent_id, created_at) where parent_id is not null;
create index stack_comments_author on public.stack_comments (author_id, stack_id, created_at desc);

grant select on public.stack_comments to anon, authenticated;
-- 글을 읽을 수 있으면 (stack_posts 의 읽기 정책이 그대로 걸림)
create policy "댓글: 읽을 수 있는 글의 댓글만" on public.stack_comments for select to anon, authenticated
  using (exists (select 1 from public.stack_posts p where p.id = post_id));

-- ── 쓰기 ──────────────────────────────────────────────────────────────────
create function public.add_comment(p_post uuid, p_parent uuid, p_reply_to uuid, p_content jsonb, p_excerpt text, p_has_image boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_post    public.stack_posts;
  v_parent  public.stack_comments;
  v_reply   public.stack_comments;
  v_excerpt text := left(btrim(regexp_replace(coalesce(p_excerpt, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 300);
  v_id      uuid;
  v_at      timestamptz := now();
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_post from public.stack_posts where id = p_post;
  if v_post.id is null or not public.can_read_board(v_post.board_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_post.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = v_post.stack_id and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if not private.post_content_ok(p_content) or octet_length(p_content::text) > 65536 then
    raise exception 'invalid_comment' using errcode = 'P0001';
  end if;
  if v_excerpt = '' and not coalesce(p_has_image, false) then
    raise exception 'empty_comment' using errcode = 'P0001';
  end if;

  -- 답글: 맨 위 댓글이 같은 글에 있어야 함. 답한 댓글은 그 줄기 안에서
  if p_parent is not null then
    select * into v_parent from public.stack_comments where id = p_parent;
    if v_parent.id is null or v_parent.post_id <> p_post or v_parent.parent_id is not null then
      raise exception 'invalid_comment' using errcode = 'P0001';
    end if;
    if p_reply_to is not null then
      select * into v_reply from public.stack_comments where id = p_reply_to;
      if v_reply.id is null or (v_reply.id <> p_parent and v_reply.parent_id is distinct from p_parent) then
        raise exception 'invalid_comment' using errcode = 'P0001';
      end if;
    end if;
  elsif p_reply_to is not null then
    raise exception 'invalid_comment' using errcode = 'P0001';
  end if;

  insert into public.stack_comments (stack_id, post_id, parent_id, reply_to, reply_to_user, author_id, content, excerpt, has_image, created_at)
  values (v_post.stack_id, p_post, p_parent, p_reply_to, v_reply.author_id, v_uid, p_content, v_excerpt, coalesce(p_has_image, false), v_at)
  returning id into v_id;

  update public.stack_posts set comment_count = comment_count + 1 where id = p_post;
  if p_parent is not null then
    update public.stack_comments set reply_count = reply_count + 1 where id = p_parent;
  end if;
  return jsonb_build_object('id', v_id, 'created_at', v_at);
end;
$$;

create function public.edit_comment(p_comment uuid, p_content jsonb, p_excerpt text, p_has_image boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c       public.stack_comments;
  v_excerpt text := left(btrim(regexp_replace(coalesce(p_excerpt, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 300);
  v_at      timestamptz := now();
begin
  select * into v_c from public.stack_comments where id = p_comment;
  if v_c.id is null or v_c.deleted then
    raise exception 'comment_not_found' using errcode = 'P0002';
  end if;
  if not public.is_account_active() or v_c.author_id is distinct from (select auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = v_c.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not private.post_content_ok(p_content) or octet_length(p_content::text) > 65536 then
    raise exception 'invalid_comment' using errcode = 'P0001';
  end if;
  if v_excerpt = '' and not coalesce(p_has_image, false) then
    raise exception 'empty_comment' using errcode = 'P0001';
  end if;
  update public.stack_comments
     set content = p_content, excerpt = v_excerpt, has_image = coalesce(p_has_image, false), edited_at = v_at
   where id = p_comment;
  return v_at;
end;
$$;

-- 지워질 때 개수 맞추기 (직접 지우기 · 글 · 계정 삭제로 함께 지워질 때 모두)
--   · 글의 댓글 수: "지워진 댓글" 로 남은 것은 남길 때 이미 뺐으므로 빼지 않음
--   · 맨 위 댓글의 답글 수
create function private.on_comment_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not old.deleted then
    update public.stack_posts set comment_count = greatest(comment_count - 1, 0) where id = old.post_id;
  end if;
  if old.parent_id is not null then
    update public.stack_comments set reply_count = greatest(reply_count - 1, 0) where id = old.parent_id;
  end if;
  return old;
end;
$$;
create trigger stack_comments_deleted after delete on public.stack_comments
  for each row execute function private.on_comment_deleted();

-- 지우기: 답글이 달린 맨 위 댓글은 "지워진 댓글" 로 남기고, 답글이 모두 사라지면 그때 함께 지움
create function public.delete_comment(p_comment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.stack_comments;
begin
  select * into v_c from public.stack_comments where id = p_comment;
  if v_c.id is null or v_c.deleted then
    raise exception 'comment_not_found' using errcode = 'P0002';
  end if;
  if not public.is_account_active()
     or (v_c.author_id is distinct from (select auth.uid()) and not public.has_stack_permission(v_c.stack_id, 'manage_boards')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_c.parent_id is null and v_c.reply_count > 0 then
    update public.stack_comments
       set deleted = true, content = '{"type":"doc","content":[]}'::jsonb, excerpt = '', has_image = false
     where id = p_comment;
    update public.stack_posts set comment_count = greatest(comment_count - 1, 0) where id = v_c.post_id;
    return;
  end if;

  delete from public.stack_comments where id = p_comment;
  -- 지워진 댓글에 남은 답글이 없으면 그것도 정리
  if v_c.parent_id is not null then
    delete from public.stack_comments where id = v_c.parent_id and deleted and reply_count = 0;
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.add_comment(uuid, uuid, uuid, jsonb, text, boolean)',
    'public.edit_comment(uuid, jsonb, text, boolean)',
    'public.delete_comment(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

revoke all on function private.on_comment_deleted() from public, anon, authenticated;

alter publication supabase_realtime add table public.stack_comments;
