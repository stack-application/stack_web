-- ─────────────────────────────────────────────────────────────────────────────
-- "사용자 프로필 정보" 위젯
--   · 위젯 종류 'profile' + 허용 설정
--   · Stack 방문 기록: 하루에 한 번만 (본인 기록만 보기, 쓰기는 함수로만)
--   · 내 통계: 역할 · 가입일 · 방문 수 (글 · 댓글 · 좋아요는 게시판 단계 전까지 0)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stack_widgets drop constraint stack_widgets_type_check;
alter table public.stack_widgets add constraint stack_widgets_type_check check (type in ('image', 'profile'));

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
  end;
$$;

-- ── 방문 기록 ─────────────────────────────────────────────────────────────
create table public.stack_visits (
  stack_id uuid not null references public.stacks (id) on delete cascade,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  day      date not null,
  primary key (stack_id, user_id, day)
);
create index stack_visits_user on public.stack_visits (user_id);

grant select on public.stack_visits to authenticated;
create policy "방문: 내 기록만 보기" on public.stack_visits for select to authenticated
  using (user_id = (select auth.uid()));

-- 오늘 방문 남기기 (한국 날짜 기준 하루 한 번). 로그인 · 활동 중 계정 · 삭제 예정 아닌 Stack 만
create function public.record_stack_visit(p_stack uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_account_active() then
    return;
  end if;
  if not exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is null) then
    return;
  end if;
  insert into public.stack_visits (stack_id, user_id, day)
  values (p_stack, v_uid, (now() at time zone 'Asia/Seoul')::date)
  on conflict do nothing;
end;
$$;

-- 이 Stack 에서 내 정보 (로그인 안 했으면 null)
create function public.stack_my_stats(p_stack uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'role',      (select role from public.stack_members where stack_id = p_stack and user_id = (select auth.uid())),
    'joined_at', (select joined_at from public.stack_members where stack_id = p_stack and user_id = (select auth.uid())),
    'visits',    (select count(*) from public.stack_visits where stack_id = p_stack and user_id = (select auth.uid())),
    'posts',     0,
    'comments',  0,
    'likes',     0
  ) end;
$$;

revoke all on function public.record_stack_visit(uuid) from public, anon;
revoke all on function public.stack_my_stats(uuid) from public, anon;
grant execute on function public.record_stack_visit(uuid) to authenticated;
grant execute on function public.stack_my_stats(uuid) to authenticated;
