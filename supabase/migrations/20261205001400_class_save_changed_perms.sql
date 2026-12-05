-- ─────────────────────────────────────────────────────────────────────────────
-- 클래스 저장 규칙 다듬기: 운영진이 아닌 클래스 관리자는 "새로 만들거나 바꾼 권한" 만 자기 권한 안이어야
--   (전에는 손대지 않은 아래 클래스에 내게 없는 권한이 있으면 저장 자체가 막혔음)
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.save_stack_classes(p_stack uuid, p_classes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_n         integer;
  v_admin     boolean;
  v_top       integer;
  v_perms     text[];
  v_protected uuid[];
  v_el        jsonb;
  v_i         integer := 0;
  v_id        uuid;
  v_name      text;
  v_color     text;
  v_cperms    text[];
  v_hoist     boolean;
  v_old       public.stack_classes;
  v_changed   text[];
begin
  if not public.has_stack_permission(p_stack, 'manage_classes') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_classes) is distinct from 'array' then
    raise exception 'invalid_class' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(p_classes);
  if v_n > 30 then
    raise exception 'class_limit' using errcode = 'P0001';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_classes) e) <> v_n
     or (select count(distinct lower(btrim(e ->> 'name'))) from jsonb_array_elements(p_classes) e) <> v_n then
    raise exception 'duplicate_class' using errcode = 'P0001';
  end if;

  v_admin := coalesce(private.stack_role(p_stack, v_uid), '') in ('owner', 'admin');
  if not v_admin then
    v_top := private.stack_rank(p_stack, v_uid);
    v_perms := private.stack_permissions_of(p_stack, v_uid);
    v_protected := array(select id from public.stack_classes where stack_id = p_stack and position >= v_top order by position desc);
  end if;

  for v_el in select value from jsonb_array_elements(p_classes) loop
    v_i := v_i + 1;
    v_id := (v_el ->> 'id')::uuid;
    v_name := btrim(coalesce(v_el ->> 'name', ''));
    v_color := upper(coalesce(v_el ->> 'color', ''));
    if jsonb_typeof(v_el -> 'permissions') is distinct from 'array' then
      raise exception 'invalid_class' using errcode = 'P0001';
    end if;
    v_cperms := array(select distinct x from jsonb_array_elements_text(v_el -> 'permissions') x order by x);
    v_hoist := coalesce((v_el ->> 'hoist')::boolean, false);
    if char_length(v_name) not between 1 and 24 or v_name ~ '[[:cntrl:]]' or v_color !~ '^#[0-9A-F]{6}$'
       or not (v_cperms <@ private.stack_permission_keys()) then
      raise exception 'invalid_class' using errcode = 'P0001';
    end if;
    if not v_admin then
      if v_i <= cardinality(v_protected) then
        -- 보호 클래스: 같은 자리 · 같은 내용
        select * into v_old from public.stack_classes where id = v_protected[v_i];
        if v_id <> v_old.id or v_name <> v_old.name or v_color <> upper(v_old.color)
           or v_cperms <> array(select distinct x from unnest(v_old.permissions) x order by x) or v_hoist <> v_old.hoist then
          raise exception 'rank_too_low' using errcode = '42501';
        end if;
      else
        -- 새로 만들거나 권한을 바꾼 부분만 내 권한 안이어야 (손대지 않은 기존 클래스는 그대로 둘 수 있음)
        select * into v_old from public.stack_classes where id = v_id and stack_id = p_stack;
        v_changed := case
          when v_old.id is null then v_cperms
          else array(select x from unnest(v_cperms) x where x <> all (v_old.permissions)
                     union
                     select x from unnest(v_old.permissions) x where x <> all (v_cperms))
        end;
        if not (v_changed <@ v_perms) then
          raise exception 'permission_too_high' using errcode = '42501';
        end if;
      end if;
    end if;
  end loop;

  -- 목록에 없는 클래스 지우기 (운영진이 아니면 보호 클래스는 위에서 이미 확인됨)
  delete from public.stack_classes
   where stack_id = p_stack
     and id not in (select (e ->> 'id')::uuid from jsonb_array_elements(p_classes) e);

  -- 이름 바꾸기 · 자리 바꾸기 중 이름이 잠깐 겹치지 않게 임시 이름으로
  update public.stack_classes set name = '~' || left(id::text, 23)
   where stack_id = p_stack and id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_classes) e);

  v_i := 0;
  for v_el in select value from jsonb_array_elements(p_classes) loop
    v_i := v_i + 1;
    insert into public.stack_classes as c (id, stack_id, name, color, position, permissions, hoist)
    values (
      (v_el ->> 'id')::uuid, p_stack, btrim(v_el ->> 'name'), upper(v_el ->> 'color'), v_n - v_i + 1,
      array(select distinct x from jsonb_array_elements_text(v_el -> 'permissions') x order by x),
      coalesce((v_el ->> 'hoist')::boolean, false)
    )
    on conflict (id) do update
       set name = excluded.name, color = excluded.color, position = excluded.position,
           permissions = excluded.permissions, hoist = excluded.hoist
     where c.stack_id = p_stack;
  end loop;
end;
$$;
