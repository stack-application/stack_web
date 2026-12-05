-- 운영 기록: Stack 정보 바꾸기에서 바뀐 항목 이름을 배열에 붙일 때 글자로 (배열 글자로 읽혀 오류 나던 것)
create or replace function private.audit_stacks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields text[] := array[]::text[];
begin
  if new.deletion_scheduled_for is distinct from old.deletion_scheduled_for then
    perform private.audit(new.id, case when new.deletion_scheduled_for is null then 'stack.delete_canceled' else 'stack.delete_requested' end, null);
  end if;
  if new.name is distinct from old.name then v_fields := array_append(v_fields, 'name'); end if;
  if new.slug is distinct from old.slug then v_fields := array_append(v_fields, 'slug'); end if;
  if new.description is distinct from old.description then v_fields := array_append(v_fields, 'description'); end if;
  if new.logo_path is distinct from old.logo_path or new.logo_color is distinct from old.logo_color then v_fields := array_append(v_fields, 'logo'); end if;
  if new.banner_path is distinct from old.banner_path then v_fields := array_append(v_fields, 'banner'); end if;
  if new.join_mode is distinct from old.join_mode or new.join_questions is distinct from old.join_questions then v_fields := array_append(v_fields, 'join'); end if;
  if new.owner_id is distinct from old.owner_id then v_fields := array_append(v_fields, 'owner'); end if;
  if cardinality(v_fields) > 0 then
    perform private.audit(new.id, 'stack.update', null, jsonb_build_object('fields', to_jsonb(v_fields), 'name', new.name));
  end if;
  return null;
end;
$$;
