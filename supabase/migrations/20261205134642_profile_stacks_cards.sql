-- 프로필의 Stack 탭이 탐색과 같은 카드(배너 · 소개 · 숫자)를 쓰도록 profile_stacks 가 카드에 필요한 값도 돌려줌
-- (반환 모양이 바뀌어 새로 만듦. 운영하는 Stack 만 · 삭제 예정 제외는 그대로)

drop function public.profile_stacks(uuid);
create function public.profile_stacks(p_user uuid)
returns table (
  id uuid, slug text, name text, description text, logo_path text, logo_color text, banner_path text, join_mode text,
  member_count integer, post_count integer, last_post_at timestamptz, created_at timestamptz, role text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.slug, s.name, s.description, s.logo_path, s.logo_color, s.banner_path, s.join_mode,
         coalesce(st.member_count, 0), coalesce(st.post_count, 0), st.last_post_at, s.created_at, sm.role
    from public.stack_members sm
    join public.stacks s on s.id = sm.stack_id
    join public.profiles p on p.id = sm.user_id
    left join public.stack_stats st on st.stack_id = s.id
   where sm.user_id = p_user
     and sm.role in ('owner', 'admin')
     and s.deletion_scheduled_for is null
     and p.deletion_scheduled_for is null and p.agreed_at is not null
   order by case sm.role when 'owner' then 0 else 1 end, sm.joined_at
   limit 50;
$$;
revoke all on function public.profile_stacks(uuid) from public;
grant execute on function public.profile_stacks(uuid) to anon, authenticated;
