-- ─────────────────────────────────────────────────────────────────────────────
-- 게시판 (Stack 설정에서 관리) · 그룹
--   · 새 권한 manage_boards: 그룹 · 게시판 만들기 · 바꾸기 · 권한 정하기
--   · 게시판: 주소(Stack 안에서 겹치지 않음) · 이름 · 설명 · 아이콘 · 보기 형태 · 읽기/쓰기 권한
--     읽기: 누구나 / 멤버 / 특정 클래스   쓰기: 멤버 / 특정 클래스 / 관리자만(게시판 관리 권한)
--     소유자 · 운영진은 언제나 읽고 쓸 수 있음. 읽을 수 없는 게시판은 목록에도 안 보임
--   · 저장은 save_stack_boards 로 한 번에 (글은 다음 단계 — 게시판을 지우면 그 글도 함께 지워지게 연결할 것)
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 권한 추가 ─────────────────────────────────────────────────────────────
create or replace function private.stack_permission_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['manage_info', 'edit_screen', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards'];
$$;

alter table public.stack_classes drop constraint stack_classes_permissions_check;
alter table public.stack_classes add constraint stack_classes_permissions_check
  check (permissions <@ array['manage_info', 'edit_screen', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards']::text[]);

-- ── 그룹 · 게시판 ─────────────────────────────────────────────────────────
create table public.stack_board_groups (
  id         uuid primary key default gen_random_uuid(),
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 24 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  position   integer not null default 0,
  created_at timestamptz not null default now(),
  unique (stack_id, id)
);
create index stack_board_groups_stack on public.stack_board_groups (stack_id, position);

create table public.stack_boards (
  id            uuid primary key default gen_random_uuid(),
  stack_id      uuid not null references public.stacks (id) on delete cascade,
  group_id      uuid,
  slug          text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$' and slug !~ '--'),
  name          text not null check (char_length(name) between 1 and 30 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  description   text check (description is null or (char_length(description) <= 200 and description !~ '[[:cntrl:]]')),
  icon          text not null default 'list'
                check (icon in ('list', 'megaphone', 'message', 'image', 'book', 'star', 'heart', 'help', 'calendar', 'code', 'music', 'gamepad', 'shopping', 'lightbulb', 'trophy', 'coffee')),
  layout        text not null default 'list' check (layout in ('list', 'gallery', 'feed')),
  read_access   text not null default 'everyone' check (read_access in ('everyone', 'members', 'classes')),
  write_access  text not null default 'members' check (write_access in ('members', 'classes', 'managers')),
  read_classes  uuid[] not null default '{}',
  write_classes uuid[] not null default '{}',
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  unique (stack_id, slug),
  foreign key (stack_id, group_id) references public.stack_board_groups (stack_id, id) on delete set null (group_id)
);
create index stack_boards_stack on public.stack_boards (stack_id, position);

-- 이 게시판을 읽을 수 있는지 / 쓸 수 있는지 (로그인한 나 기준)
create function private.board_member_ok(p_stack uuid, p_access text, p_classes uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then false
    when coalesce(private.stack_role(p_stack, (select auth.uid())), '') in ('owner', 'admin') then true
    when not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = (select auth.uid())) then false
    when p_access = 'members' then true
    when p_access = 'classes' then exists (
      select 1 from public.stack_member_classes
       where stack_id = p_stack and user_id = (select auth.uid()) and class_id = any (p_classes))
    when p_access = 'managers' then public.has_stack_permission(p_stack, 'manage_boards')
    else false
  end;
$$;

create function public.can_read_board(p_board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select b.read_access = 'everyone'
         or private.board_member_ok(b.stack_id, b.read_access, b.read_classes)
         or public.has_stack_permission(b.stack_id, 'manage_boards')
    from public.stack_boards b
   where b.id = p_board;
$$;

create function public.can_write_board(p_board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_account_active()
         and not exists (select 1 from public.stacks s where s.id = b.stack_id and s.deletion_scheduled_for is not null)
         and public.can_read_board(b.id)
         and private.board_member_ok(b.stack_id, b.write_access, b.write_classes)
    from public.stack_boards b
   where b.id = p_board;
$$;

grant execute on function public.can_read_board(uuid) to anon, authenticated;
grant execute on function public.can_write_board(uuid) to authenticated;
revoke all on function public.can_write_board(uuid) from public, anon;

-- 보기: 그룹은 누구나, 게시판은 읽을 수 있는 것만 (쓰기는 함수로만)
grant select on public.stack_board_groups to anon, authenticated;
create policy "게시판 그룹: 누구나 보기" on public.stack_board_groups for select to anon, authenticated using (true);
grant select on public.stack_boards to anon, authenticated;
create policy "게시판: 읽을 수 있는 것만" on public.stack_boards for select to anon, authenticated using (public.can_read_board(id));

-- ── 한 번에 저장 ─────────────────────────────────────────────────────────
-- p_groups: [{id, name}] 순서대로 · p_boards: [{id, group_id|null, slug, name, description, icon, layout, read_access, write_access, read_classes, write_classes}] 순서대로
create function public.save_stack_boards(p_stack uuid, p_groups jsonb, p_boards jsonb)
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
    insert into public.stack_boards as b
      (id, stack_id, group_id, slug, name, description, icon, layout, read_access, write_access, read_classes, write_classes, position)
    values (
      (v_el ->> 'id')::uuid, p_stack, (v_el ->> 'group_id')::uuid, lower(btrim(v_el ->> 'slug')), btrim(v_el ->> 'name'), v_desc,
      coalesce(v_el ->> 'icon', 'list'), coalesce(v_el ->> 'layout', 'list'),
      coalesce(v_el ->> 'read_access', 'everyone'), coalesce(v_el ->> 'write_access', 'members'), v_rc, v_wc, v_i
    )
    on conflict (id) do update
       set group_id = excluded.group_id, slug = excluded.slug, name = excluded.name, description = excluded.description,
           icon = excluded.icon, layout = excluded.layout, read_access = excluded.read_access, write_access = excluded.write_access,
           read_classes = excluded.read_classes, write_classes = excluded.write_classes, position = excluded.position
     where b.stack_id = p_stack;
  end loop;
end;
$$;

revoke all on function public.save_stack_boards(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_stack_boards(uuid, jsonb, jsonb) to authenticated;

-- 다른 운영진 · 보는 사람 화면에도 바로
alter publication supabase_realtime add table public.stack_board_groups, public.stack_boards;
