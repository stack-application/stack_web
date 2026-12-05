-- 가린 글 읽기 정책 고침: 로그인하지 않은 방문자(anon)는 has_stack_permission 을 부를 수 없어 글 읽기가 오류가 났음
-- → 정책에서 쓰는 판단을 함수 하나로 (security definer, anon 도 부를 수 있음)

create function public.can_see_hidden_post(p_stack uuid, p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (p_author = (select auth.uid())
          or public.has_stack_permission(p_stack, 'manage_boards')
          or public.is_site_admin());
$$;
revoke all on function public.can_see_hidden_post(uuid, uuid) from public;
grant execute on function public.can_see_hidden_post(uuid, uuid) to anon, authenticated;

drop policy "글: 읽을 수 있는 게시판의 글만 (가린 글은 작성자 · 운영진만)" on public.stack_posts;
create policy "글: 읽을 수 있는 게시판의 글만 (가린 글은 작성자 · 운영진만)" on public.stack_posts for select to anon, authenticated
  using (public.can_read_board(board_id) and (hidden_at is null or public.can_see_hidden_post(stack_id, author_id)));
