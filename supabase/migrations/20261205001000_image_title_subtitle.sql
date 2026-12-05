-- ─────────────────────────────────────────────────────────────────────────────
-- 이미지 위젯 글: 제목 · 소제목 (이전의 caption 은 예전 값 호환을 위해 그대로 허용)
-- ─────────────────────────────────────────────────────────────────────────────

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
  end;
$$;
