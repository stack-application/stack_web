-- Stack 멤버 수 · 글 수를 화면에서 바로 (실시간)
--   private.stack_stats → public.stack_stats (숫자만 있는 표, 누구나 보기 · 쓰기는 트리거로만)
--   사이드바 Stack 이름 아래 "멤버 N명" 이 가입 · 탈퇴 때 바로 바뀌게 실시간에 넣음

alter table private.stack_stats set schema public;
grant select on public.stack_stats to anon, authenticated;
create policy "Stack 수: 누구나 보기" on public.stack_stats for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.stack_stats;

-- 표 위치가 바뀌어서 함수를 다시 (내용은 같음)
create or replace function private.on_stack_stats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'stacks' then
    insert into public.stack_stats (stack_id) values (new.id) on conflict do nothing;
    return new;
  elsif tg_table_name = 'stack_members' then
    if tg_op = 'INSERT' then
      update public.stack_stats set member_count = member_count + 1 where stack_id = new.stack_id;
      return new;
    end if;
    update public.stack_stats set member_count = greatest(member_count - 1, 0) where stack_id = old.stack_id;
    return old;
  else
    if tg_op = 'INSERT' then
      update public.stack_stats
         set post_count = post_count + 1, last_post_at = greatest(coalesce(last_post_at, new.created_at), new.created_at)
       where stack_id = new.stack_id;
      return new;
    end if;
    update public.stack_stats set post_count = greatest(post_count - 1, 0) where stack_id = old.stack_id;
    return old;
  end if;
end;
$$;

create or replace function public.explore_stacks(p_sort text default 'popular', p_query text default '', p_offset integer default 0, p_limit integer default 24)
returns table (
  id uuid, slug text, name text, description text, logo_path text, logo_color text, join_mode text,
  member_count integer, post_count integer, last_post_at timestamptz, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select replace(replace(replace(left(btrim(coalesce(p_query, '')), 40), '\', '\\'), '%', '\%'), '_', '\_') as t
  )
  select s.id, s.slug, s.name, s.description, s.logo_path, s.logo_color, s.join_mode,
         coalesce(st.member_count, 0), coalesce(st.post_count, 0), st.last_post_at, s.created_at
    from public.stacks s
    left join public.stack_stats st on st.stack_id = s.id
    cross join q
   where s.deletion_scheduled_for is null
     and (q.t = '' or s.name ilike '%' || q.t || '%' or s.slug ilike '%' || q.t || '%' or coalesce(s.description, '') ilike '%' || q.t || '%')
   order by
     case when p_sort = 'popular' then coalesce(st.member_count, 0) end desc nulls last,
     case when p_sort = 'active' then st.last_post_at end desc nulls last,
     s.created_at desc, s.id
  offset least(greatest(coalesce(p_offset, 0), 0), 2000)
   limit least(greatest(coalesce(p_limit, 24), 1), 50);
$$;
