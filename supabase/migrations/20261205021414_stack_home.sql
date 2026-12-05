-- Stack 홈: 운영진이 블록(글 · 사진 · 배너 · 새 글 · 버튼)으로 꾸미는 첫 화면.
-- 권한 manage_home 이 있는 사람만 바꿈. 누구나 봄.

-- ── 권한 종류에 홈 꾸미기 추가 ────────────────────────────────────────────
create or replace function private.stack_permission_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['manage_info', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards', 'manage_home'];
$$;

alter table public.stack_classes drop constraint stack_classes_permissions_check;
alter table public.stack_classes add constraint stack_classes_permissions_check
  check (permissions <@ array['manage_info', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards', 'manage_home']::text[]);

-- ── 홈 ────────────────────────────────────────────────────────────────────
create table public.stack_homes (
  stack_id   uuid primary key references public.stacks (id) on delete cascade,
  content    jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint stack_homes_content_ok check (private.post_content_ok(content))
);

grant select on public.stack_homes to anon, authenticated;
create policy "홈: 누구나 보기" on public.stack_homes for select to anon, authenticated using (true);

-- 저장 (p_content 가 null 이면 홈을 없앰 → 첫 화면은 다시 글 목록)
create function public.save_stack_home(p_stack uuid, p_content jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_at  timestamptz := now();
begin
  if v_uid is null or not public.is_account_active() or not public.has_stack_permission(p_stack, 'manage_home') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if p_content is null then
    delete from public.stack_homes where stack_id = p_stack;
    return v_at;
  end if;
  if not private.post_content_ok(p_content) then
    raise exception 'invalid_post' using errcode = 'P0001';
  end if;
  insert into public.stack_homes (stack_id, content, updated_by, updated_at)
  values (p_stack, p_content, v_uid, v_at)
  on conflict (stack_id) do update set content = excluded.content, updated_by = v_uid, updated_at = v_at;
  return v_at;
end;
$$;

revoke all on function public.save_stack_home(uuid, jsonb) from public, anon;
grant execute on function public.save_stack_home(uuid, jsonb) to authenticated;

-- 바뀌면 보고 있는 사람에게 바로
alter publication supabase_realtime add table public.stack_homes;
