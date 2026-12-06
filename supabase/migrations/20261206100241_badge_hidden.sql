-- 배지 숨기기: 받은 배지마다 '이름 옆에 보이기' (받은 기록은 그대로, 끄면 looks_of 에서 빠짐)
alter table public.user_badges add column hidden boolean not null default false;

create function public.set_badge_hidden(p_badge text, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.user_badges set hidden = coalesce(p_hidden, false) where user_id = v_uid and badge_id = p_badge;
  if not found then
    raise exception 'badge_not_found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.set_badge_hidden(text, boolean) from public, anon;
grant execute on function public.set_badge_hidden(text, boolean) to authenticated;

create or replace function public.looks_of(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select p.id,
           l.frame, l.effect,
           case when l.title_text is not null then l.title end as title,
           case when l.title is not null then l.title_text end as title_text,
           coalesce((select jsonb_agg(ub.badge_id order by b.sort, ub.awarded_at)
                       from public.user_badges ub join public.badges b on b.id = ub.badge_id
                      where ub.user_id = p.id and not ub.hidden), '[]'::jsonb) as badges
      from public.profiles p
      left join public.user_looks l on l.user_id = p.id
     where p.id = any (p_ids[1:200])
       and (l.user_id is not null or exists (select 1 from public.user_badges ub where ub.user_id = p.id and not ub.hidden))
  ) x;
$$;
