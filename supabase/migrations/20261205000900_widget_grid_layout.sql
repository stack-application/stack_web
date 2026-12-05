-- ─────────────────────────────────────────────────────────────────────────────
-- 위젯 배치를 2차원으로: 12칸 격자 위 위치·크기 (x, y, w, h) — 기기마다
--   · layout = {"d": 데스크톱, "t": 태블릿(없으면 데스크톱과 같게), "p": 휴대폰(없으면 자동으로 한 줄씩)}
--   · 행 높이는 칸 너비에 비례 → 화면 폭이 달라도 배치 비율 그대로
--   · 기존 순서·너비(span_*) 는 줄 채우기로 위치를 계산해 옮기고 지움
--   · 이미지 비율에 "자유" 추가 (비율 고정 안 함)
-- ─────────────────────────────────────────────────────────────────────────────

create function private.validate_widget_layout(p jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'd') is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p) x where x not in ('d', 't', 'p')) then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'layout';
  end if;
  foreach k in array array['d', 't', 'p'] loop
    v := p -> k;
    continue when v is null or jsonb_typeof(v) = 'null';
    if jsonb_typeof(v) <> 'object'
       or (select count(*) from jsonb_object_keys(v)) <> 4
       or exists (select 1 from jsonb_each(v) e
                   where e.key not in ('x', 'y', 'w', 'h') or jsonb_typeof(e.value) <> 'number'
                      or (e.value #>> '{}')::numeric <> trunc((e.value #>> '{}')::numeric))
       or (v ->> 'x')::int not between 0 and 11
       or (v ->> 'w')::int not between 1 and 12
       or (v ->> 'x')::int + (v ->> 'w')::int > 12
       or (v ->> 'y')::int not between 0 and 5000
       or (v ->> 'h')::int not between 1 and 400 then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = 'layout ' || k;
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

create or replace function private.stack_widgets_before_write()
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
  perform private.validate_widget_layout(new.layout);

  if v_src is not null and (tg_op = 'INSERT' or v_src is distinct from old.config ->> 'src') then
    if not exists (select 1 from storage.objects where bucket_id = 'stack-media' and name = v_src) then
      raise exception 'invalid_widget' using errcode = 'P0001', detail = 'src';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

alter table public.stack_widgets add column layout jsonb;

-- 기존 위젯: 데스크톱 순서·너비로 줄을 채워 위치 계산, 높이는 비율(기본 16:9)로
do $$
declare
  r     record;
  cur   uuid;
  x     int;
  y     int;
  row_h int;
  w     int;
  h     int;
  ratio numeric;
begin
  for r in select * from public.stack_widgets order by stack_id, sort loop
    if cur is distinct from r.stack_id then
      cur := r.stack_id; x := 0; y := 0; row_h := 0;
    end if;
    w := r.span_d;
    ratio := case coalesce(r.config ->> 'ratio', '16:9')
      when '1:1' then 1 when '4:3' then 4.0 / 3 when '3:2' then 1.5 when '16:9' then 16.0 / 9 when '21:9' then 21.0 / 9
      when '3:4' then 0.75 when '2:3' then 2.0 / 3 when '9:16' then 9.0 / 16
      when 'custom' then (r.config ->> 'ratioW')::numeric / (r.config ->> 'ratioH')::numeric
      when 'original' then coalesce((r.config ->> 'w')::numeric / nullif((r.config ->> 'h')::numeric, 0), 16.0 / 9)
      else 16.0 / 9 end;
    h := greatest(2, round(2 * w / ratio));
    if x + w > 12 then
      x := 0; y := y + row_h; row_h := 0;
    end if;
    update public.stack_widgets set layout = jsonb_build_object('d', jsonb_build_object('x', x, 'y', y, 'w', w, 'h', h)) where id = r.id;
    x := x + w;
    row_h := greatest(row_h, h);
  end loop;
end;
$$;

alter table public.stack_widgets alter column layout set default '{"d": {"x": 0, "y": 0, "w": 6, "h": 7}}'::jsonb;
alter table public.stack_widgets alter column layout set not null;
alter table public.stack_widgets drop column span_d, drop column span_t, drop column span_p;

grant insert (layout) on public.stack_widgets to authenticated;
grant update (layout) on public.stack_widgets to authenticated;

-- 한꺼번에 반영: 배치(layout) 포함, 순서(sort)는 보내는 순서(읽는 순서)
create or replace function public.publish_stack_widgets(p_stack uuid, p_widgets jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_row jsonb;
  v_i   integer := 0;
begin
  if not public.can_edit_stack(p_stack) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_widgets) is distinct from 'array' or jsonb_array_length(p_widgets) > 100 then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'list';
  end if;

  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into v_ids from jsonb_array_elements(p_widgets) e;
  if cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x) then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'duplicate id';
  end if;

  delete from public.stack_widgets where stack_id = p_stack and id <> all (v_ids);

  for v_row in select value from jsonb_array_elements(p_widgets) loop
    v_i := v_i + 1;
    insert into public.stack_widgets as w (id, stack_id, type, sort, layout, hide_d, hide_t, hide_p, config)
    values (
      (v_row ->> 'id')::uuid,
      p_stack,
      v_row ->> 'type',
      v_i,
      v_row -> 'layout',
      (v_row ->> 'hide_d')::boolean,
      (v_row ->> 'hide_t')::boolean,
      (v_row ->> 'hide_p')::boolean,
      coalesce(v_row -> 'config', '{}'::jsonb)
    )
    on conflict (id) do update
       set sort = excluded.sort,
           layout = excluded.layout,
           hide_d = excluded.hide_d,
           hide_t = excluded.hide_t,
           hide_p = excluded.hide_p,
           config = excluded.config
     where w.stack_id = p_stack
       and (w.sort, w.layout, w.hide_d, w.hide_t, w.hide_p, w.config)
           is distinct from
           (excluded.sort, excluded.layout, excluded.hide_d, excluded.hide_t, excluded.hide_p, excluded.config);
  end loop;
end;
$$;
