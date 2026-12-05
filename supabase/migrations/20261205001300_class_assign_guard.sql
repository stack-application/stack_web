-- ─────────────────────────────────────────────────────────────────────────────
-- 클래스 주기 보안 보강 + 차단 목록 정책 명시
--   · 운영진이 아닌 클래스 관리자는 자기가 가진 권한만 담긴 클래스만 넣고 뺄 수 있음
--     (낮은 클래스라도 내게 없는 권한이 있으면 나에게 줘서 권한을 늘릴 수 있었음)
--   · 차단 목록은 함수(list_stack_bans)로만 — 직접 보기 없음을 정책으로 명시
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.set_member_classes(p_stack uuid, p_user uuid, p_class_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_ids    uuid[] := coalesce(p_class_ids, '{}');
  v_top    integer;
  v_admin  boolean;
  v_now    uuid[];
begin
  if not public.has_stack_permission(p_stack, 'manage_classes') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = p_user) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.stack_classes where stack_id = p_stack and id = any (v_ids)) <> cardinality(array(select distinct unnest(v_ids))) then
    raise exception 'invalid_class' using errcode = 'P0001';
  end if;
  v_now := array(select class_id from public.stack_member_classes where stack_id = p_stack and user_id = p_user);
  v_admin := coalesce(private.stack_role(p_stack, v_uid), '') in ('owner', 'admin');
  if not v_admin then
    v_top := private.stack_rank(p_stack, v_uid);
    if p_user <> v_uid and private.stack_rank(p_stack, p_user) >= v_top then
      raise exception 'rank_too_low' using errcode = '42501';
    end if;
    -- 넣거나 빼는 클래스는 모두 내 최고 클래스보다 낮고, 내가 가진 권한만 담고 있어야 (나에게 주며 권한을 늘리는 것 방지)
    if exists (
      select 1 from public.stack_classes c
       where c.stack_id = p_stack
         and ((c.id = any (v_ids)) <> (c.id = any (v_now)))
         and (c.position >= v_top or not (c.permissions <@ private.stack_permissions_of(p_stack, v_uid)))
    ) then
      raise exception 'rank_too_low' using errcode = '42501';
    end if;
  end if;
  delete from public.stack_member_classes where stack_id = p_stack and user_id = p_user and class_id <> all (v_ids);
  insert into public.stack_member_classes (stack_id, user_id, class_id)
  select p_stack, p_user, x from unnest(v_ids) x
  on conflict do nothing;
end;
$$;

create policy "차단: 직접 보기 없음 (목록은 함수로만)" on public.stack_bans for select to authenticated using (false);
