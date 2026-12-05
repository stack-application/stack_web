-- 프로필: 이 사람이 운영하는 Stack (주인 · 운영진)
-- 가입 목록(stack_members)은 본인만 볼 수 있어서, 프로필에는 공개해도 되는 '운영하는 Stack' 만 이 함수로 보여 줌.
-- 삭제 예정인 Stack · 동의 전/탈퇴 대기 계정은 빼고. 로그인 전에도 볼 수 있음.

create function public.profile_stacks(p_user uuid)
returns table (id uuid, slug text, name text, logo_path text, logo_color text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.slug, s.name, s.logo_path, s.logo_color, sm.role
    from public.stack_members sm
    join public.stacks s on s.id = sm.stack_id
    join public.profiles p on p.id = sm.user_id
   where sm.user_id = p_user
     and sm.role in ('owner', 'admin')
     and s.deletion_scheduled_for is null
     and p.deletion_scheduled_for is null and p.agreed_at is not null
   order by case sm.role when 'owner' then 0 else 1 end, sm.joined_at
   limit 50;
$$;
revoke all on function public.profile_stacks(uuid) from public;
grant execute on function public.profile_stacks(uuid) to anon, authenticated;
