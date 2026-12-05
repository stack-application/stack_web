-- ─────────────────────────────────────────────────────────────────────────────
-- Stack 첫 화면 위젯 (사이트 빌더식 배치)
--   · public.stack_widgets: 위젯 한 개 = 한 줄. 순서(sort) · 기기별 너비(12칸 중 몇 칸) · 기기별 숨김 · 설정(config)
--   · 누구나 보기, 운영진(만든 사람·운영진)만 쓰기. 삭제 예정 Stack 은 수정 불가
--   · config 는 위젯 종류마다 허용된 키·값만 (private.widget_spec) — 링크는 http(s) 만, 색은 테마 이름 또는 #hex
--   · 사진은 stack-media 버킷 "<stack id>/<uuid>.webp|jpg". 위젯에서 빠지거나 Stack 이 지워지면 삭제 목록으로
-- ─────────────────────────────────────────────────────────────────────────────

-- 이 Stack 을 편집할 수 있는지 (활성 계정 + 운영진 + 삭제 예정 아님)
create function public.can_edit_stack(p_stack uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_account_active() and exists (
    select 1
      from public.stack_members m
      join public.stacks s on s.id = m.stack_id
     where m.stack_id = p_stack
       and m.user_id = (select auth.uid())
       and m.role in ('owner', 'admin')
       and s.deletion_scheduled_for is null
  );
$$;

-- 저장소 경로 "<stack id>/<uuid>.(webp|jpg)" 의 Stack 을 편집할 수 있는지 (형식이 다르면 false)
create function public.can_edit_stack_path(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(webp|jpg)$' then
    return false;
  end if;
  return public.can_edit_stack(split_part(p_name, '/', 1)::uuid);
end;
$$;

revoke all on function public.can_edit_stack(uuid) from public, anon;
revoke all on function public.can_edit_stack_path(text) from public, anon;
grant execute on function public.can_edit_stack(uuid) to authenticated;
grant execute on function public.can_edit_stack_path(text) to authenticated;

-- 위젯 종류별 허용 설정. t: num(min,max) · bool · enum(v) · text(max) · hex · color(테마 이름 또는 hex) · url · src
create function private.widget_spec(p_type text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_type
    when 'image' then '{
      "src":            {"t": "src", "null": true},
      "w":              {"t": "num", "min": 1, "max": 20000},
      "h":              {"t": "num", "min": 1, "max": 20000},
      "alt":            {"t": "text", "max": 300},
      "ratio":          {"t": "enum", "v": ["original", "1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "2:3", "9:16", "custom"]},
      "ratioW":         {"t": "num", "min": 1, "max": 100},
      "ratioH":         {"t": "num", "min": 1, "max": 100},
      "phoneRatio":     {"t": "enum", "v": ["same", "original", "1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "2:3", "9:16"]},
      "fit":            {"t": "enum", "v": ["cover", "contain"]},
      "focusX":         {"t": "num", "min": 0, "max": 100},
      "focusY":         {"t": "num", "min": 0, "max": 100},
      "zoom":           {"t": "num", "min": 1, "max": 3},
      "radius":         {"t": "num", "min": 0, "max": 64},
      "radiusLinked":   {"t": "bool"},
      "radiusTL":       {"t": "num", "min": 0, "max": 64},
      "radiusTR":       {"t": "num", "min": 0, "max": 64},
      "radiusBR":       {"t": "num", "min": 0, "max": 64},
      "radiusBL":       {"t": "num", "min": 0, "max": 64},
      "borderWidth":    {"t": "num", "min": 0, "max": 16},
      "borderColor":    {"t": "color"},
      "borderStyle":    {"t": "enum", "v": ["solid", "dashed", "dotted"]},
      "shadow":         {"t": "enum", "v": ["none", "sm", "md", "lg"]},
      "brightness":     {"t": "num", "min": 0, "max": 200},
      "contrast":       {"t": "num", "min": 0, "max": 200},
      "saturate":       {"t": "num", "min": 0, "max": 200},
      "grayscale":      {"t": "num", "min": 0, "max": 100},
      "blur":           {"t": "num", "min": 0, "max": 20},
      "overlayColor":   {"t": "hex"},
      "overlayOpacity": {"t": "num", "min": 0, "max": 90},
      "overlayStyle":   {"t": "enum", "v": ["solid", "bottom", "top"]},
      "caption":        {"t": "text", "max": 200},
      "captionPos":     {"t": "enum", "v": ["none", "below", "bottom", "center", "top"]},
      "captionAlign":   {"t": "enum", "v": ["left", "center", "right"]},
      "captionSize":    {"t": "enum", "v": ["sm", "md", "lg"]},
      "click":          {"t": "enum", "v": ["none", "link", "lightbox"]},
      "linkUrl":        {"t": "url", "null": true},
      "linkNewTab":     {"t": "bool"},
      "hover":          {"t": "enum", "v": ["none", "zoom", "lift", "dim"]},
      "bg":             {"t": "enum", "v": ["none", "surface"]}
    }'::jsonb
  end;
$$;

create function private.validate_widget_config(p_type text, p_stack uuid, p_config jsonb)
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
      when 'src'   then v_str ~ ('^' || p_stack::text || '/[0-9a-f-]{36}\.(webp|jpg)$')
      else false
    end) then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
    end if;
  end loop;
end;
$$;

-- ── 위젯 ──────────────────────────────────────────────────────────────────
create table public.stack_widgets (
  id         uuid primary key default gen_random_uuid(),
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  type       text not null check (type in ('image')),
  sort       integer not null default 0,
  -- 기기별 너비: 12칸 중 몇 칸 (데스크톱 · 태블릿 · 휴대폰)
  span_d     smallint not null default 12 check (span_d between 1 and 12),
  span_t     smallint not null default 12 check (span_t between 1 and 12),
  span_p     smallint not null default 12 check (span_p between 1 and 12),
  -- 기기별 숨김
  hide_d     boolean not null default false,
  hide_t     boolean not null default false,
  hide_p     boolean not null default false,
  config     jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index stack_widgets_stack_sort on public.stack_widgets (stack_id, sort);

grant select on public.stack_widgets to anon, authenticated;
grant insert (id, stack_id, type, sort, span_d, span_t, span_p, hide_d, hide_t, hide_p, config) on public.stack_widgets to authenticated;
grant update (sort, span_d, span_t, span_p, hide_d, hide_t, hide_p, config) on public.stack_widgets to authenticated;
grant delete on public.stack_widgets to authenticated;

create policy "위젯: 누구나 보기" on public.stack_widgets for select to anon, authenticated using (true);
create policy "위젯: 운영진 추가" on public.stack_widgets for insert to authenticated
  with check (public.is_account_active() and public.can_edit_stack(stack_id));
create policy "위젯: 운영진 수정" on public.stack_widgets for update to authenticated
  using (public.is_account_active() and public.can_edit_stack(stack_id))
  with check (public.is_account_active() and public.can_edit_stack(stack_id));
create policy "위젯: 운영진 삭제" on public.stack_widgets for delete to authenticated
  using (public.is_account_active() and public.can_edit_stack(stack_id));

-- 쓰기 전 검사: 개수 제한 · 만든 사람 · 설정 검사 · 사진 파일이 실제로 있는지
create function private.stack_widgets_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src text := new.config ->> 'src';
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.stack_widgets where stack_id = new.stack_id) >= 100 then
      raise exception 'widget_limit' using errcode = 'P0001';
    end if;
    new.created_by := (select auth.uid());
    new.created_at := now();
  elsif new.stack_id <> old.stack_id or new.type <> old.type then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'immutable';
  end if;

  perform private.validate_widget_config(new.type, new.stack_id, new.config);

  if v_src is not null and (tg_op = 'INSERT' or v_src is distinct from old.config ->> 'src') then
    if not exists (select 1 from storage.objects where bucket_id = 'stack-media' and name = v_src) then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = 'src';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger stack_widgets_before_write
  before insert or update on public.stack_widgets
  for each row execute function private.stack_widgets_before_write();

-- 사진이 바뀌거나 위젯이 지워져 더 이상 아무 위젯도 안 쓰는 사진은 삭제 목록으로
create function private.stack_widgets_release_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text := old.config ->> 'src';
begin
  if v_old is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and (new.config ->> 'src') is not distinct from v_old then
    return null;
  end if;
  if exists (select 1 from public.stack_widgets where config ->> 'src' = v_old) then
    return null;
  end if;
  perform private.enqueue_storage_deletion('stack-media', array[v_old]);
  return null;
end;
$$;

create trigger stack_widgets_release_media
  after update or delete on public.stack_widgets
  for each row execute function private.stack_widgets_release_media();

-- Stack 이 완전히 지워지면 (유예 끝 · 만든 사람 탈퇴) 그 Stack 폴더의 사진 전부 삭제 목록으로 (올리고 안 쓴 사진 포함)
create function private.stacks_release_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.enqueue_storage_deletion('stack-media', array(
    select o.name from storage.objects o
     where o.bucket_id = 'stack-media' and o.name like old.id::text || '/%'
  ));
  return null;
end;
$$;

create trigger stacks_release_media
  after delete on public.stacks
  for each row execute function private.stacks_release_media();

-- 순서 바꾸기 (한 번에)
create function public.reorder_stack_widgets(p_stack uuid, p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.can_edit_stack(p_stack) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if cardinality(p_ids) > 100 then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'too many';
  end if;
  update public.stack_widgets w
     set sort = x.ord
    from unnest(p_ids) with ordinality as x (id, ord)
   where w.id = x.id and w.stack_id = p_stack and w.sort is distinct from x.ord;
end;
$$;

revoke all on function public.reorder_stack_widgets(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_stack_widgets(uuid, uuid[]) to authenticated;

alter publication supabase_realtime add table public.stack_widgets;

-- ── 사진 버킷 ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stack-media', 'stack-media', true, 5242880, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy "Stack 미디어: 운영진이 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'stack-media' and public.is_account_active() and public.can_edit_stack_path(name));
create policy "Stack 미디어: 운영진 조회"
  on storage.objects for select to authenticated
  using (bucket_id = 'stack-media' and public.can_edit_stack_path(name));
