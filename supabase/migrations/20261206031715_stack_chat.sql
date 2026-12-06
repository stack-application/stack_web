-- Stack 채팅방: 게시판의 한 종류 (kind 'chat'). 그룹 · 순서 · 사이드바 · 읽기/쓰기 권한(멤버 · 특정 클래스 · 관리자)을 게시판과 같이 씀
-- · stack_boards.kind ('posts' | 'chat', 만든 뒤 못 바꿈). 채팅방은 '누구나 읽기' 없음
-- · 읽기 권한에 'managers'(관리자만) 추가 — 게시판 · 채팅방 모두
-- · stack_chat_messages: 읽을 수 있는 사람만 보임 (can_read_board), 쓰기는 send_stack_chat · delete_stack_chat 로만, 실시간
-- · 운영진이 남의 메시지를 지우면 운영 기록 'chat.delete'
-- · 사진 정리(cleanup_unused_post_media)가 채팅 사진도 찾게
-- · 글은 채팅방에 못 올림

alter table public.stack_boards add column kind text not null default 'posts' check (kind in ('posts', 'chat'));
alter table public.stack_boards drop constraint stack_boards_read_access_check;
alter table public.stack_boards add constraint stack_boards_read_access_check check (read_access in ('everyone', 'members', 'classes', 'managers'));
alter table public.stack_boards add constraint stack_boards_chat_private check (kind <> 'chat' or read_access <> 'everyone');

-- 글은 글 게시판에만
create function private.post_board_is_posts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.stack_boards where id = new.board_id and kind = 'chat') then
    raise exception 'invalid_board' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.post_board_is_posts() from public, anon, authenticated;
create trigger stack_posts_board_kind before insert or update of board_id on public.stack_posts
  for each row execute function private.post_board_is_posts();

CREATE OR REPLACE FUNCTION public.save_stack_boards(p_stack uuid, p_groups jsonb, p_boards jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
       or jsonb_typeof(v_el -> 'read_classes') is distinct from 'array' or jsonb_typeof(v_el -> 'write_classes') is distinct from 'array'
       or coalesce(v_el ->> 'kind', 'posts') not in ('posts', 'chat')
       -- 채팅방은 Stack 사람들끼리 (누구나 읽기 없음)
       or (coalesce(v_el ->> 'kind', 'posts') = 'chat' and coalesce(v_el ->> 'read_access', 'everyone') = 'everyone') then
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

  -- 게시판 ↔ 채팅방은 만든 뒤 바꿀 수 없음
  if exists (
    select 1 from jsonb_array_elements(p_boards) e
      join public.stack_boards b on b.id = (e ->> 'id')::uuid and b.stack_id = p_stack
     where b.kind <> coalesce(e ->> 'kind', 'posts')
  ) then
    raise exception 'invalid_board' using errcode = 'P0001';
  end if;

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
       prefixes, prefix_required, position, kind)
    values (
      (v_el ->> 'id')::uuid, p_stack, (v_el ->> 'group_id')::uuid, lower(btrim(v_el ->> 'slug')), btrim(v_el ->> 'name'), v_desc,
      coalesce(v_el ->> 'icon', 'list'), coalesce(v_el ->> 'layout', 'list'),
      coalesce(v_el ->> 'read_access', 'everyone'), coalesce(v_el ->> 'write_access', 'members'), v_rc, v_wc,
      -- 말머리가 없으면 "꼭 고르기" 는 의미 없으니 끔
      v_pre, coalesce((v_el ->> 'prefix_required')::boolean, false) and jsonb_array_length(v_pre) > 0, v_i,
      coalesce(v_el ->> 'kind', 'posts')
    )
    on conflict (id) do update
       set group_id = excluded.group_id, slug = excluded.slug, name = excluded.name, description = excluded.description,
           icon = excluded.icon, layout = excluded.layout, read_access = excluded.read_access, write_access = excluded.write_access,
           read_classes = excluded.read_classes, write_classes = excluded.write_classes,
           prefixes = excluded.prefixes, prefix_required = excluded.prefix_required, position = excluded.position
     where b.stack_id = p_stack;
  end loop;
end;
$function$;

create table public.stack_chat_messages (
  id         uuid primary key default gen_random_uuid(),
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  board_id   uuid not null references public.stack_boards (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null default '' check (char_length(body) <= 4000),
  content    jsonb check (content is null or (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 100000)),
  reply_to   uuid references public.stack_chat_messages (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete set null
);
create index stack_chat_messages_board on public.stack_chat_messages (board_id, created_at desc);
create index stack_chat_messages_author on public.stack_chat_messages (author_id);
create index stack_chat_messages_stack on public.stack_chat_messages (stack_id);

grant select on public.stack_chat_messages to authenticated;
create policy "채팅: 그 방을 읽을 수 있는 사람" on public.stack_chat_messages for select to authenticated
  using (public.can_read_board(board_id));
alter publication supabase_realtime add table public.stack_chat_messages;

-- 보내기: 쓸 수 있는 사람만, 사진 · 파일은 이 Stack 저장소의 내 폴더 것만
create function public.send_stack_chat(p_board uuid, p_body text, p_content jsonb default null, p_reply_to uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  b       public.stack_boards;
  v_body  text := btrim(coalesce(p_body, ''));
  v_base  text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into b from public.stack_boards where id = p_board;
  if b.id is null or b.kind <> 'chat' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not coalesce(public.can_write_board(p_board), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_body) > 4000 or v_body ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' or (v_body = '' and p_content is null) then
    raise exception 'invalid_message' using errcode = 'P0001';
  end if;
  if p_content is not null then
    if jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 100000 then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
    if exists (
      select 1
        from (
          select x from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image").attrs.src') x
          union all
          select x from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.src') x
        ) q (s)
       where s #>> '{}' is null
          or left(s #>> '{}', char_length(v_base || 'post-media/' || b.stack_id::text || '/' || v_uid::text || '/'))
             <> v_base || 'post-media/' || b.stack_id::text || '/' || v_uid::text || '/'
    ) or exists (
      select 1 from jsonb_path_query(p_content, 'strict $.** ? (@.type == "file").attrs.src') s
       where s #>> '{}' is null
          or left(s #>> '{}', char_length(v_base || 'post-files/' || b.stack_id::text || '/' || v_uid::text || '/'))
             <> v_base || 'post-files/' || b.stack_id::text || '/' || v_uid::text || '/'
    ) then
      raise exception 'invalid_message' using errcode = 'P0001';
    end if;
  end if;
  if p_reply_to is not null
     and not exists (select 1 from public.stack_chat_messages where id = p_reply_to and board_id = p_board and deleted_at is null) then
    raise exception 'invalid_reply' using errcode = 'P0001';
  end if;
  -- 너무 빨리 많이 보내지 않게
  if (select count(*) from public.stack_chat_messages where author_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.stack_chat_messages (stack_id, board_id, author_id, body, content, reply_to)
  values (b.stack_id, p_board, v_uid, v_body, p_content, p_reply_to)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.send_stack_chat(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.send_stack_chat(uuid, text, jsonb, uuid) to authenticated;

-- 지우기: 쓴 사람 · 게시판 관리 권한. 지운 자리는 남기고 내용만 비움 (실시간으로 바로 사라지게)
create function public.delete_stack_chat(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  m     public.stack_chat_messages;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into m from public.stack_chat_messages where id = p_id;
  if m.id is null or m.deleted_at is not null then
    return;
  end if;
  if m.author_id <> v_uid and not public.has_stack_permission(m.stack_id, 'manage_boards') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.stack_chat_messages
     set deleted_at = now(), deleted_by = v_uid, body = '', content = null
   where id = p_id;
end;
$$;
revoke all on function public.delete_stack_chat(uuid) from public, anon;
grant execute on function public.delete_stack_chat(uuid) to authenticated;

-- 운영 기록: 운영진이 남의 메시지를 지움
create function private.audit_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null and new.deleted_by is distinct from new.author_id then
    perform private.audit(new.stack_id, 'chat.delete', new.author_id,
      jsonb_build_object('board', (select name from public.stack_boards where id = new.board_id), 'excerpt', left(old.body, 80)));
  end if;
  return null;
end;
$$;
revoke all on function private.audit_chat() from public, anon, authenticated;
create trigger stack_chat_messages_audit after update on public.stack_chat_messages for each row execute function private.audit_chat();

CREATE OR REPLACE FUNCTION private.cleanup_unused_post_media()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_refs  text[];
  v_names text[];
  v_total integer := 0;
  v_bucket text;
begin
  -- 쓰이는 주소 모두: "버킷/경로" (블록 종류와 상관없이 내용 어디에 있든)
  select coalesce(array_agg(distinct m[1] || '/' || m[2]), '{}') into v_refs
    from (
      select content::text t from public.stack_posts
      union all select content::text from public.stack_comments where content is not null
      union all select content::text from public.stack_post_drafts
      union all select content::text from public.stack_homes
      union all select content::text from public.stack_welcomes
      union all select content::text from public.stack_chat_messages where content is not null
      union all select content::text from private.hidden_comments
      union all select snapshot::text from public.reports where snapshot is not null
      union all select config::text from public.stack_widgets
    ) s
    cross join lateral regexp_matches(s.t, '/storage/v1/object/public/(post-media|post-files)/([0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+)', 'g') m;

  -- 안전장치: 글에 우리 주소가 있는데 하나도 못 찾았다면(뽑기가 고장) 아무것도 지우지 않음
  if cardinality(v_refs) = 0
     and exists (select 1 from public.stack_posts where content::text like '%/object/public/post-media/%' or content::text like '%/object/public/post-files/%') then
    raise warning 'cleanup_unused_post_media: 쓰이는 주소를 찾지 못해 건너뜀';
    return 0;
  end if;

  foreach v_bucket in array array['post-media', 'post-files'] loop
    select coalesce(array_agg(x.name), '{}') into v_names
      from (
        select o.name from storage.objects o
         where o.bucket_id = v_bucket
           and o.created_at < now() - interval '1 day'
           and o.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+$'
           and not ((v_bucket || '/' || o.name) = any (v_refs))
         limit 500
      ) x;
    perform private.enqueue_storage_deletion(v_bucket, v_names);
    v_total := v_total + cardinality(v_names);
  end loop;
  return v_total;
end;
$function$;
