-- 칭호: 글자는 직접 정하고(user_looks.title_text, 12자), 상점에서는 칭호 '디자인'(아이콘 · 바탕 · 움직임)을 삼
-- · 예전 글자 칭호 상품은 판매 중지 (가진 사람은 그대로 — 화면은 기본 디자인으로 그림)
-- · looks_of: title = 디자인 id, title_text = 글자 (글자가 없으면 칭호를 안 보임)

alter table public.user_looks add column title_text text
  check (title_text is null or (char_length(title_text) between 1 and 12 and title_text = btrim(title_text) and title_text !~ '[[:cntrl:]]'));

update public.shop_items set active = false where kind = 'title';
insert into public.shop_items (id, kind, name, description, price, sort) values
  ('title_basic', 'title', '기본', '깔끔한 칭호 바탕에 이름표 아이콘', 300, 110),
  ('title_leaf', 'title', '새싹', '연두 바탕에 새싹 아이콘', 500, 120),
  ('title_star', 'title', '별빛', '포인트 색으로 빛나는 별 칭호', 800, 130),
  ('title_flame', 'title', '불꽃', '불꽃이 일렁이는 칭호', 1300, 140),
  ('title_crown', 'title', '왕관', '금빛이 흐르는 왕관 칭호', 2000, 150),
  ('title_aurora', 'title', '오로라', '여러 색 테두리가 흐르는 칭호', 3000, 160);

-- 칭호 글자 정하기 (null · 빈 글자면 지움)
create function public.set_title_text(p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_text text := nullif(btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')), '');
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_text is not null and (char_length(v_text) > 12 or v_text ~ '[[:cntrl:]]') then
    raise exception 'invalid_title' using errcode = 'P0001';
  end if;
  insert into public.user_looks (user_id) values (v_uid) on conflict do nothing;
  update public.user_looks set title_text = v_text where user_id = v_uid;
end;
$$;
revoke all on function public.set_title_text(text) from public, anon;
grant execute on function public.set_title_text(text) to authenticated;

create or replace function public.looks_of(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select p.id,
           l.frame, l.effect,
           case when l.title_text is not null then l.title end as title,
           case when l.title is not null then l.title_text end as title_text,
           coalesce((select jsonb_agg(ub.badge_id order by b.sort, ub.awarded_at)
                       from public.user_badges ub join public.badges b on b.id = ub.badge_id
                      where ub.user_id = p.id), '[]'::jsonb) as badges
      from public.profiles p
      left join public.user_looks l on l.user_id = p.id
     where p.id = any (p_ids[1:200])
       and (l.user_id is not null or exists (select 1 from public.user_badges ub where ub.user_id = p.id))
  ) x;
$$;
