-- ─────────────────────────────────────────────────────────────────────────────
-- 첫 화면 편집 없앰: Stack 첫 화면은 정해진 배치 (Stack 사이드바 · 검색 · 글 목록)
--   · 권한 'edit_screen'(첫 화면 편집) 삭제 — 클래스에 있던 것도 지움
--   · 위젯 · 위젯 사진 쓰기는 이제 아무도 못 함 (can_edit_stack 은 늘 false)
--     위젯 표 · 사진은 그대로 둠 (지우지 않음)
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function private.stack_permission_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['manage_info', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards'];
$$;

update public.stack_classes set permissions = array_remove(permissions, 'edit_screen') where 'edit_screen' = any (permissions);

alter table public.stack_classes drop constraint stack_classes_permissions_check;
alter table public.stack_classes add constraint stack_classes_permissions_check
  check (permissions <@ array['manage_info', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards']::text[]);

create or replace function public.can_edit_stack(p_stack uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false;
$$;
