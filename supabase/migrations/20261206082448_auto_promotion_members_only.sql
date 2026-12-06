-- 자동 등업: 소유자 · 운영진은 빼고 일반 멤버만 · 돌려주는 값은 새로 등업한 사람 수

create or replace function private.apply_promotions(p_stack uuid, p_user uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       record;
  v_n     integer := 0;
  v_rows  integer;
  v_best  jsonb := '{}'::jsonb;
  v_key   text;
begin
  if not exists (select 1 from public.stack_promotion_rules where stack_id = p_stack)
     or exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    return 0;
  end if;
  -- 저절로 주는 클래스는 운영 기록에 남기지 않음 (audit_member_classes 가 봄)
  perform set_config('stack.auto_promotion', '1', true);

  for r in
    with members as (
      select m.user_id, m.joined_at, coalesce(v.visit_days, 0) as visits,
             (select count(*) from public.stack_posts p where p.author_id = m.user_id and p.stack_id = p_stack) as posts,
             (select count(*) from public.stack_comments c where c.author_id = m.user_id and c.stack_id = p_stack and not c.deleted) as comments
        from public.stack_members m
        join public.profiles pf on pf.id = m.user_id and pf.agreed_at is not null and pf.deletion_scheduled_for is null
        left join public.stack_member_visits v on v.stack_id = m.stack_id and v.user_id = m.user_id
       where m.stack_id = p_stack and m.role = 'member' and (p_user is null or m.user_id = p_user)
    )
    select ru.class_id, ru.replace_lower, c.position, c.name, mb.user_id
      from public.stack_promotion_rules ru
      join public.stack_classes c on c.id = ru.class_id
      cross join members mb
     where ru.stack_id = p_stack
       and mb.joined_at <= now() - make_interval(days => ru.min_days)
       and mb.visits >= ru.min_visits
       and mb.posts >= ru.min_posts
       and mb.comments >= ru.min_comments
       and not exists (select 1 from private.stack_promotion_done d
                        where d.stack_id = p_stack and d.user_id = mb.user_id and d.class_id = ru.class_id)
     order by c.position asc
  loop
    insert into private.stack_promotion_done (stack_id, user_id, class_id) values (p_stack, r.user_id, r.class_id)
    on conflict do nothing;
    insert into public.stack_member_classes (stack_id, user_id, class_id) values (p_stack, r.user_id, r.class_id)
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    -- 이미 가진 클래스면 (운영진이 먼저 줬으면) 그대로 두고 알리지 않음
    continue when v_rows = 0;
    v_n := v_n + 1;
    if r.replace_lower then
      delete from public.stack_member_classes mc
       using public.stack_promotion_rules lr, public.stack_classes lc
       where mc.stack_id = p_stack and mc.user_id = r.user_id
         and lr.stack_id = p_stack and lr.class_id = mc.class_id
         and lc.id = mc.class_id and lc.position < r.position;
    end if;
    -- 사람마다 가장 높은 것만 알림 (낮은 것부터 돌므로 마지막이 가장 높음)
    v_best := v_best || jsonb_build_object(r.user_id::text, r.name);
  end loop;

  for v_key in select jsonb_object_keys(v_best) loop
    perform private.notify(v_key::uuid, 'promoted', p_stack, null, null, null, v_best ->> v_key);
  end loop;

  perform set_config('stack.auto_promotion', '', true);
  -- 새로 등업한 사람 수
  return (select count(*)::integer from jsonb_object_keys(v_best));
end;
$$;
