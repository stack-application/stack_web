-- 예약된 Stack 주소(stack-official · official · admin 등)는 사이트 운영자만 쓸 수 있게
--   주소 확인(check_stack_slug) · 만들기(create_stack) · 주소 바꾸기(update_stack) 가 모두 이 함수를 씀
--   → 운영자가 부르면 "예약 아님"으로 판단 (부르는 사람에 따라 달라지므로 immutable → stable)

create or replace function private.is_reserved_stack_slug(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_slug = any (array[
    'new', 'create', 'explore', 'search', 'settings', 'setting', 'login', 'logout', 'signup', 'auth', 'callback',
    'api', 'app', 'admin', 'administrator', 'root', 'system', 'support', 'help', 'official', 'staff', 'mod',
    'moderator', 'security', 'stack', 'stacks', 'stackhq', 'stack-official', 'team', 'about', 'blog', 'status',
    'terms', 'privacy', 'legal', 'notifications', 'feed', 'home', 'me', 'my', 'www', 'mail', 'dev', 'null', 'undefined'
  ])
  and not public.is_site_admin();
$$;
revoke all on function private.is_reserved_stack_slug(text) from public, anon, authenticated;
