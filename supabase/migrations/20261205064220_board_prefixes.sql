-- ─────────────────────────────────────────────────────────────────────────────
-- 말머리
--   · 게시판마다 말머리 목록 (이름 · 아이콘(아이콘 이름 또는 이모지, 없어도 됨) · 색), 최대 20개
--     게시판 관리 권한이 있는 사람이 게시판 설정에서 정함 (save_stack_boards 로 함께 저장)
--   · "꼭 고르기" 를 켜면 그 게시판에 글을 올릴 때 말머리를 골라야 함
--   · 글은 고른 말머리의 id 만 가짐 (말머리를 지우면 글에는 표시되지 않음)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stack_boards
  add column prefixes jsonb not null default '[]'::jsonb check (jsonb_typeof(prefixes) = 'array' and jsonb_array_length(prefixes) <= 20),
  add column prefix_required boolean not null default false;

alter table public.stack_posts
  add column prefix_id text check (prefix_id is null or prefix_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
alter table public.stack_post_drafts
  add column prefix_id text check (prefix_id is null or prefix_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

-- 말머리 목록 검사 · 정리 (이름 1~12자, 아이콘 · 색은 정해진 형식만)
create function private.clean_board_prefixes(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_el    jsonb;
  v_out   jsonb := '[]'::jsonb;
  v_ids   text[] := '{}';
  v_name  text;
  v_icon  text;
  v_color text;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 20 then
    raise exception 'invalid_prefix' using errcode = 'P0001';
  end if;
  for v_el in select value from jsonb_array_elements(p) loop
    v_name := btrim(coalesce(v_el ->> 'name', ''));
    v_icon := coalesce(v_el ->> 'icon', '');
    v_color := coalesce(v_el ->> 'color', 'gray');
    if coalesce(v_el ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (v_el ->> 'id') = any (v_ids)
       or char_length(v_name) not between 1 and 12 or v_name ~ '[[:cntrl:]]'
       or not (
         v_icon = ''
         or (char_length(v_icon) <= 64 and v_icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
         or (char_length(v_icon) <= 16 and v_icon ~ '[^\x01-\x7f]' and v_icon !~ '[[:space:][:cntrl:]<>"''&\\/]')
       )
       or v_color not in ('accent', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red') then
      raise exception 'invalid_prefix' using errcode = 'P0001';
    end if;
    v_ids := v_ids || (v_el ->> 'id');
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_el ->> 'id', 'name', v_name, 'icon', v_icon, 'color', v_color));
  end loop;
  return v_out;
end;
$$;
revoke all on function private.clean_board_prefixes(jsonb) from public, anon, authenticated;

-- ── 게시판 저장: 말머리 함께 ───────────────────────────────────────────────
create or replace function public.save_stack_boards(p_stack uuid, p_groups jsonb, p_boards jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_el    jsonb;
  v_i     integer := 0;
  v_gids  uuid[];
  v_slug  text;
  v_desc  text;
  v_rc    uuid[];
  v_wc    uuid[];
  v_pre   jsonb;
begin
  if not public.has_stack_permission(p_stack, 'manage_boards') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_groups) is distinct from 'array' or jsonb_typeof(p_boards) is distinct from 'array' then
    raise exception 'invalid_board' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_groups) > 20 then
    raise exception 'group_limit' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_boards) > 100 then
    raise exception 'board_limit' using errcode = 'P0001';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_groups) e) <> jsonb_array_length(p_groups)
     or (select count(distinct e ->> 'id') from jsonb_array_elements(p_boards) e) <> jsonb_array_length(p_boards) then
    raise exception 'invalid_board' using errcode = 'P0001';
  end if;
  if (select count(distinct lower(e ->> 'slug')) from jsonb_array_elements(p_boards) e) <> jsonb_array_length(p_boards) then
    raise exception 'duplicate_board_slug' using errcode = 'P0001';
  end if;
  v_gids := array(select (e ->> 'id')::uuid from jsonb_array_elements(p_groups) e);

  -- 검사
  for v_el in select value from jsonb_array_elements(p_groups) loop
    if char_length(btrim(coalesce(v_el ->> 'name', ''))) not between 1 and 24 or (v_el ->> 'name') ~ '[[:cntrl:]]' then
      raise exception 'invalid_group' using errcode = 'P0001';
    end if;
  end loop;
  for v_el in select value from jsonb_array_elements(p_boards) loop
    v_slug := lower(btrim(coalesce(v_el ->> 'slug', '')));
    if v_slug !~ '^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$' or v_slug ~ '--'
       or char_length(btrim(coalesce(v_el ->> 'name', ''))) not between 1 and 30 or (v_el ->> 'name') ~ '[[:cntrl:]]'
       or char_length(coalesce(v_el ->> 'description', '')) > 200 or coalesce(v_el ->> 'description', '') ~ '[[:cntrl:]]'
       or (v_el ->> 'group_id' is not null and not ((v_el ->> 'group_id')::uuid = any (v_gids)))
       or jsonb_typeof(v_el -> 'read_classes') is distinct from 'array' or jsonb_typeof(v_el -> 'write_classes') is distinct from 'array' then
      raise exception 'invalid_board' using errcode = 'P0001';
    end if;
    -- 클래스는 이 Stack 것만
    if exists (
      select 1 from jsonb_array_elements_text((v_el -> 'read_classes') || (v_el -> 'write_classes')) x
       where not exists (select 1 from public.stack_classes c where c.stack_id = p_stack and c.id = x::uuid)
    ) then
      raise exception 'invalid_class' using errcode = 'P0001';
    end if;
    perform private.clean_board_prefixes(v_el -> 'prefixes');
  end loop;

  -- 빠진 것 지우기
  delete from public.stack_boards where stack_id = p_stack and id <> all (array(select (e ->> 'id')::uuid from jsonb_array_elements(p_boards) e));
  delete from public.stack_board_groups where stack_id = p_stack and id <> all (v_gids);

  -- 그룹 (순서대로)
  v_i := 0;
  for v_el in select value from jsonb_array_elements(p_groups) loop
    v_i := v_i + 1;
    insert into public.stack_board_groups as g (id, stack_id, name, position)
    values ((v_el ->> 'id')::uuid, p_stack, btrim(v_el ->> 'name'), v_i)
    on conflict (id) do update set name = excluded.name, position = excluded.position where g.stack_id = p_stack;
  end loop;

  -- 주소가 잠깐 겹치지 않게 임시 주소로
  update public.stack_boards set slug = 'x' || substr(md5(id::text), 1, 30)
   where stack_id = p_stack and id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_boards) e);

  v_i := 0;
  for v_el in select value from jsonb_array_elements(p_boards) loop
    v_i := v_i + 1;
    v_desc := nullif(btrim(coalesce(v_el ->> 'description', '')), '');
    v_rc := array(select distinct x::uuid from jsonb_array_elements_text(v_el -> 'read_classes') x);
    v_wc := array(select distinct x::uuid from jsonb_array_elements_text(v_el -> 'write_classes') x);
    v_pre := private.clean_board_prefixes(v_el -> 'prefixes');
    insert into public.stack_boards as b
      (id, stack_id, group_id, slug, name, description, icon, layout, read_access, write_access, read_classes, write_classes,
       prefixes, prefix_required, position)
    values (
      (v_el ->> 'id')::uuid, p_stack, (v_el ->> 'group_id')::uuid, lower(btrim(v_el ->> 'slug')), btrim(v_el ->> 'name'), v_desc,
      coalesce(v_el ->> 'icon', 'list'), coalesce(v_el ->> 'layout', 'list'),
      coalesce(v_el ->> 'read_access', 'everyone'), coalesce(v_el ->> 'write_access', 'members'), v_rc, v_wc,
      -- 말머리가 없으면 "꼭 고르기" 는 의미 없으니 끔
      v_pre, coalesce((v_el ->> 'prefix_required')::boolean, false) and jsonb_array_length(v_pre) > 0, v_i
    )
    on conflict (id) do update
       set group_id = excluded.group_id, slug = excluded.slug, name = excluded.name, description = excluded.description,
           icon = excluded.icon, layout = excluded.layout, read_access = excluded.read_access, write_access = excluded.write_access,
           read_classes = excluded.read_classes, write_classes = excluded.write_classes,
           prefixes = excluded.prefixes, prefix_required = excluded.prefix_required, position = excluded.position
     where b.stack_id = p_stack;
  end loop;
end;
$$;

-- ── 글 올리기 · 고치기: 말머리 ──────────────────────────────────────────────
drop function public.publish_post(uuid, uuid, text, jsonb, text, boolean, uuid);
create function public.publish_post(
  p_stack uuid, p_board uuid, p_title text, p_content jsonb, p_excerpt text, p_has_image boolean, p_post uuid default null, p_prefix text default null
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
  v_board   public.stack_boards;
  v_number  integer;
  v_id      uuid;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  select * into v_board from public.stack_boards where id = p_board and stack_id = p_stack;
  if v_board.id is null then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;
  if char_length(v_title) not between 1 and 150 or v_title ~ '[[:cntrl:]]' then
    raise exception 'invalid_title' using errcode = 'P0001';
  end if;
  if not private.post_content_ok(p_content) then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;
  -- 말머리: 이 게시판 것만, "꼭 고르기" 면 있어야 함
  if p_prefix is not null and not exists (select 1 from jsonb_array_elements(v_board.prefixes) e where e ->> 'id' = p_prefix) then
    raise exception 'invalid_prefix' using errcode = 'P0001';
  end if;
  if p_prefix is null and v_board.prefix_required then
    raise exception 'prefix_required' using errcode = 'P0001';
  end if;

  if p_post is null then
    if not public.can_write_board(p_board) then
      raise exception 'cannot_write' using errcode = '42501';
    end if;
    -- 글 번호: Stack 마다 1부터 (같은 Stack 에 동시에 올려도 겹치지 않게 잠금)
    perform 1 from public.stacks where id = p_stack for update;
    select coalesce(max(number), 0) + 1 into v_number from public.stack_posts where stack_id = p_stack;
    insert into public.stack_posts (stack_id, board_id, author_id, number, title, content, excerpt, has_image, prefix_id)
    values (p_stack, p_board, v_uid, v_number, v_title, p_content, v_excerpt, coalesce(p_has_image, false), p_prefix)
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
         has_image = coalesce(p_has_image, false), prefix_id = p_prefix, edited_at = now()
   where id = p_post;
  delete from public.stack_post_drafts where user_id = v_uid and post_id = p_post;
  return jsonb_build_object('id', v_post.id, 'number', v_post.number);
end;
$$;
revoke all on function public.publish_post(uuid, uuid, text, jsonb, text, boolean, uuid, text) from public, anon;
grant execute on function public.publish_post(uuid, uuid, text, jsonb, text, boolean, uuid, text) to authenticated;

-- ── 임시 저장: 말머리도 ─────────────────────────────────────────────────────
drop function public.save_post_draft(uuid, uuid, uuid, text, jsonb);
create function public.save_post_draft(p_stack uuid, p_post uuid, p_board uuid, p_title text, p_content jsonb, p_prefix text default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_title  text := left(btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:]]+', ' ', 'g')), 150);
  v_at     timestamptz := now();
  v_prefix text := case when p_prefix ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p_prefix end;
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
    insert into public.stack_post_drafts (stack_id, user_id, board_id, title, content, prefix_id, updated_at)
    values (p_stack, v_uid, p_board, v_title, p_content, v_prefix, v_at)
    on conflict (user_id, stack_id) where post_id is null
    do update set board_id = excluded.board_id, title = excluded.title, content = excluded.content, prefix_id = excluded.prefix_id, updated_at = v_at;
  else
    if not exists (select 1 from public.stack_posts where id = p_post and stack_id = p_stack and author_id = v_uid) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    insert into public.stack_post_drafts (stack_id, user_id, post_id, board_id, title, content, prefix_id, updated_at)
    values (p_stack, v_uid, p_post, p_board, v_title, p_content, v_prefix, v_at)
    on conflict (user_id, post_id) where post_id is not null
    do update set board_id = excluded.board_id, title = excluded.title, content = excluded.content, prefix_id = excluded.prefix_id, updated_at = v_at;
  end if;
  return v_at;
end;
$$;
revoke all on function public.save_post_draft(uuid, uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.save_post_draft(uuid, uuid, uuid, text, jsonb, text) to authenticated;
