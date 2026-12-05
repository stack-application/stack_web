-- ─────────────────────────────────────────────────────────────────────────────
-- 게시판 위젯 2종 + 위젯끼리 연결
--   · 'boards' 게시판 목록: 그룹 · 게시판 고르기 (고른 게시판을 연결된 위젯에 보냄)
--   · 'posts'  글 목록: 게시판 하나 / 전체 / 연결된 게시판 목록 위젯이 고른 것
--   · 연결은 받는 위젯 설정에 보내는 위젯 id 로 (posts.inBoard). 규칙 종류 'id' · 'ids' 추가
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stack_widgets drop constraint stack_widgets_type_check;
alter table public.stack_widgets add constraint stack_widgets_type_check check (type in ('image', 'profile', 'boards', 'posts'));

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

    if v_kind = 'ids' then
      -- 고른 것 목록 (예: 보여 줄 게시판들)
      if jsonb_typeof(r.value) <> 'array' or jsonb_array_length(r.value) > (v_rule ->> 'max')::int
         or exists (select 1 from jsonb_array_elements(r.value) x
                     where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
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
      when 'id'    then v_str ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      when 'src'   then v_str ~ ('^' || p_stack::text || '/[0-9a-f-]{36}\.(webp|jpg|gif|png|avif)$')
      else false
    end) then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = r.key;
    end if;
  end loop;
end;
$$;

create or replace function private.widget_spec(p_type text)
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
      "ratio":          {"t": "enum", "v": ["free", "original", "1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "2:3", "9:16", "custom"]},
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
      "title":          {"t": "text", "max": 120},
      "subtitle":       {"t": "text", "max": 240},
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
    when 'profile' then '{
      "title":        {"t": "text", "max": 40},
      "layout":       {"t": "enum", "v": ["vertical", "horizontal"]},
      "avatarSize":   {"t": "enum", "v": ["sm", "md", "lg"]},
      "align":        {"t": "enum", "v": ["left", "center"]},
      "surface":      {"t": "enum", "v": ["card", "plain"]},
      "radius":       {"t": "num", "min": 0, "max": 32},
      "showHandle":   {"t": "bool"},
      "showRole":     {"t": "bool"},
      "showJoined":   {"t": "bool"},
      "showVisits":   {"t": "bool"},
      "showPosts":    {"t": "bool"},
      "showComments": {"t": "bool"},
      "showLikes":    {"t": "bool"}
    }'::jsonb
    when 'boards' then '{
      "title":       {"t": "text", "max": 40},
      "orientation": {"t": "enum", "v": ["vertical", "horizontal"]},
      "boardMode":   {"t": "enum", "v": ["all", "pick"]},
      "boards":      {"t": "ids", "max": 100},
      "showGroups":  {"t": "bool"},
      "showIcons":   {"t": "bool"},
      "showAll":     {"t": "bool"},
      "allLabel":    {"t": "text", "max": 20},
      "size":        {"t": "enum", "v": ["sm", "md", "lg"]},
      "highlight":   {"t": "enum", "v": ["soft", "accent", "bar"]},
      "dividers":    {"t": "bool"},
      "surface":     {"t": "enum", "v": ["card", "plain"]},
      "radius":      {"t": "num", "min": 0, "max": 32}
    }'::jsonb
    when 'posts' then '{
      "source":       {"t": "enum", "v": ["link", "board", "all"]},
      "inBoard":      {"t": "id", "null": true},
      "boardId":      {"t": "id", "null": true},
      "showHeader":   {"t": "bool"},
      "showDesc":     {"t": "bool"},
      "showWrite":    {"t": "bool"},
      "view":         {"t": "enum", "v": ["table", "list", "cards"]},
      "colPrefix":    {"t": "bool"},
      "colNumber":    {"t": "bool"},
      "colAuthor":    {"t": "bool"},
      "colDate":      {"t": "bool"},
      "colViews":     {"t": "bool"},
      "colLikes":     {"t": "bool"},
      "colComments":  {"t": "bool"},
      "perPage":      {"t": "num", "min": 3, "max": 50},
      "showNotices":  {"t": "bool"},
      "dateFormat":   {"t": "enum", "v": ["relative", "date"]},
      "density":      {"t": "enum", "v": ["compact", "normal", "relaxed"]},
      "paging":       {"t": "enum", "v": ["pages", "more", "none"]},
      "stripes":      {"t": "bool"},
      "surface":      {"t": "enum", "v": ["card", "plain"]},
      "radius":       {"t": "num", "min": 0, "max": 32}
    }'::jsonb
  end;
$$;
