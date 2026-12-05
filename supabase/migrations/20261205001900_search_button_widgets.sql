-- ─────────────────────────────────────────────────────────────────────────────
-- 검색창 · 버튼 위젯
--   · 'search' 검색창: 검색어를 연결된 글 목록 위젯에 보냄 (posts.inQuery)
--   · 'button' 버튼: 글쓰기(연결된 게시판 목록이 고른 게시판 또는 정한 게시판) · 링크
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stack_widgets drop constraint stack_widgets_type_check;
alter table public.stack_widgets add constraint stack_widgets_type_check
  check (type in ('image', 'profile', 'boards', 'posts', 'search', 'button'));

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
      "inQuery":      {"t": "id", "null": true},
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
    when 'search' then '{
      "placeholder": {"t": "text", "max": 40},
      "size":        {"t": "enum", "v": ["sm", "md", "lg"]},
      "look":        {"t": "enum", "v": ["filled", "outline"]},
      "radius":      {"t": "num", "min": 0, "max": 32},
      "showButton":  {"t": "bool"}
    }'::jsonb
    when 'button' then '{
      "label":       {"t": "text", "max": 30},
      "icon":        {"t": "text", "max": 64},
      "showIcon":    {"t": "bool"},
      "action":      {"t": "enum", "v": ["write", "link"]},
      "boardSource": {"t": "enum", "v": ["link", "board"]},
      "inBoard":     {"t": "id", "null": true},
      "boardId":     {"t": "id", "null": true},
      "linkUrl":     {"t": "url", "null": true},
      "linkNewTab":  {"t": "bool"},
      "look":        {"t": "enum", "v": ["accent", "neutral", "outline", "soft"]},
      "size":        {"t": "enum", "v": ["sm", "md", "lg"]},
      "fullWidth":   {"t": "bool"},
      "align":       {"t": "enum", "v": ["left", "center", "right"]},
      "radius":      {"t": "num", "min": 0, "max": 32}
    }'::jsonb
  end;
$$;
