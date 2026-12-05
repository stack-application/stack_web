-- ─────────────────────────────────────────────────────────────────────────────
-- 위젯 사진: 고화질 원본도 그대로 올릴 수 있게
--   · stack-media 버킷: 30MB, PNG · AVIF 추가 (원본 그대로 올리기)
--   · 경로 검사 · 삭제 목록에 .png .avif
-- ─────────────────────────────────────────────────────────────────────────────

update storage.buckets
   set allowed_mime_types = array['image/webp', 'image/jpeg', 'image/gif', 'image/png', 'image/avif'],
       file_size_limit = 31457280
 where id = 'stack-media';

create or replace function private.enqueue_storage_deletion(p_bucket text, p_names text[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.storage_deletion_queue (bucket_id, name)
  select p_bucket, n
    from unnest(coalesce(p_names, '{}')) as n
   where n ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|gif|png|avif)$'
  on conflict (bucket_id, name) do nothing;
$$;

create or replace function public.can_edit_stack_path(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(webp|jpg|gif|png|avif)$' then
    return false;
  end if;
  return public.can_edit_stack(split_part(p_name, '/', 1)::uuid);
end;
$$;

create or replace function private.validate_widget_config(p_type text, p_stack uuid, p_config jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_spec jsonb := private.widget_spec(p_type);
  v_rule jsonb;
  v_kind text;
  v_str  text;
  v_num  numeric;
  r      record;
begin
  if v_spec is null then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'type';
  end if;
  if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text) > 8192 then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'config';
  end if;

  for r in select key, value from jsonb_each(p_config) loop
    v_rule := v_spec -> r.key;
    if v_rule is null then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = 'unknown ' || left(r.key, 40);
    end if;
    if jsonb_typeof(r.value) = 'null' then
      if coalesce((v_rule ->> 'null')::boolean, false) then
        continue;
      end if;
      raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
    end if;

    v_kind := v_rule ->> 't';
    if v_kind = 'num' then
      if jsonb_typeof(r.value) <> 'number' then
        raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
      end if;
      v_num := (r.value #>> '{}')::numeric;
      if v_num < (v_rule ->> 'min')::numeric or v_num > (v_rule ->> 'max')::numeric then
        raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
      end if;
      continue;
    end if;
    if v_kind = 'bool' then
      if jsonb_typeof(r.value) <> 'boolean' then
        raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
      end if;
      continue;
    end if;

    -- 나머지는 모두 문자열
    if jsonb_typeof(r.value) <> 'string' then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
    end if;
    v_str := r.value #>> '{}';
    if not (case v_kind
      when 'enum'  then (v_rule -> 'v') ? v_str
      when 'text'  then char_length(v_str) <= (v_rule ->> 'max')::int and v_str !~ '[[:cntrl:]]'
      when 'hex'   then v_str ~ '^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$'
      when 'color' then v_str in ('border', 'border-strong', 'accent', 'text', 'text-muted', 'surface', 'bg')
                        or v_str ~ '^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$'
      when 'url'   then char_length(v_str) <= 2048 and v_str ~* '^https?://[^[:space:]<>"''`\\]+$'
      when 'src'   then v_str ~ ('^' || p_stack::text || '/[0-9a-f-]{36}\.(webp|jpg|gif|png|avif)$')
      else false
    end) then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
    end if;
  end loop;
end;
$$;
