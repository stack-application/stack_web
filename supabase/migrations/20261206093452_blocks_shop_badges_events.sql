-- ─────────────────────────────────────────────────────────────────────────────
-- 블록 (Stack 전체 포인트) · 상점 · 기념 배지 · 이벤트
--
-- 블록
-- · wallets: 사람마다 남은 블록 · 모은 블록 · 출석(마지막 날 · 연속 일수). block_ledger: 들어오고 나간 내역 (나만 보임)
-- · 모으기 (모두 서버가 줌, 하루 = 한국 날짜)
--     가입 환영 100 · 출석 하루 10 (7일 연속마다 +30, check_in)
--     글 5 (하루 50까지) · 댓글 1 (하루 30까지) — 멤버 5명 이상인 Stack 에서만 (혼자 만든 Stack 에서 쌓기 막기)
--     좋아요 받기 2 (하루 100까지, 누른 사람마다 글 하나에 한 번, 가입 3일 넘은 계정이 누른 것만)
-- · 지운 · 가린 글 · 댓글로 받은 블록은 돌려받음 (남은 블록보다 많이는 빼지 않음)
--
-- 상점
-- · shop_items: 테두리(frame) · 닉네임 효과(effect) · 칭호(title). 모양은 화면이 id 로 그림
-- · buy_shop_item: 사고 바로 착용 · equip_shop_item: 바꾸거나 벗기. 착용한 것 user_looks (누구나 보임)
--
-- 배지 · 이벤트
-- · badges · user_badges (누구나 보임). site_events: 사이트 이벤트 (기간 · 내용, signup_badge 면 기간 안에 가입한 사람에게 배지)
-- · 이름 · 사진 옆 꾸미기는 looks_of(ids) 로 한 번에
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 블록 ──────────────────────────────────────────────────────────────────
create table public.wallets (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  balance       integer not null default 0 check (balance >= 0),
  earned        integer not null default 0 check (earned >= 0),
  last_check_in date,
  streak        integer not null default 0 check (streak >= 0),
  updated_at    timestamptz not null default now()
);
grant select on public.wallets to authenticated;
create policy "블록: 내 것만" on public.wallets for select to authenticated using (user_id = (select auth.uid()));

create table public.block_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  amount     integer not null check (amount <> 0),
  reason     text not null check (reason in ('welcome', 'attendance', 'streak', 'post', 'comment', 'like', 'purchase', 'reclaim', 'event')),
  -- 무엇 때문에 (글 · 댓글 id), 누가 (좋아요 누른 사람), 산 것
  ref        uuid,
  actor      uuid,
  item       text,
  created_at timestamptz not null default now()
);
create index block_ledger_user on public.block_ledger (user_id, created_at desc);
create index block_ledger_ref on public.block_ledger (ref) where ref is not null;
grant select on public.block_ledger to authenticated;
create policy "블록 내역: 내 것만" on public.block_ledger for select to authenticated using (user_id = (select auth.uid()));

-- 블록 주고 빼기 (빼는 것은 남은 만큼만) — 실제로 움직인 양
create function private.give_blocks(p_user uuid, p_amount integer, p_reason text, p_ref uuid default null, p_actor uuid default null, p_item text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount integer := p_amount;
begin
  if p_user is null or coalesce(p_amount, 0) = 0 or not exists (select 1 from public.profiles where id = p_user) then
    return 0;
  end if;
  insert into public.wallets (user_id) values (p_user) on conflict do nothing;
  if v_amount < 0 then
    v_amount := -least(-v_amount, (select balance from public.wallets where user_id = p_user for update));
    if v_amount = 0 then
      return 0;
    end if;
  end if;
  insert into public.block_ledger (user_id, amount, reason, ref, actor, item) values (p_user, v_amount, p_reason, p_ref, p_actor, p_item);
  update public.wallets
     set balance = balance + v_amount, earned = earned + greatest(v_amount, 0), updated_at = now()
   where user_id = p_user;
  return v_amount;
end;
$$;
revoke all on function private.give_blocks(uuid, integer, text, uuid, uuid, text) from public, anon, authenticated;

-- 오늘(한국 날짜) 이 이유로 받은 블록
create function private.blocks_today(p_user uuid, p_reason text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0)::integer from public.block_ledger
   where user_id = p_user and reason = p_reason
     and created_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
$$;
revoke all on function private.blocks_today(uuid, text) from public, anon, authenticated;

-- 이 글 · 댓글로 받고 아직 돌려받지 않은 블록
create function private.blocks_for(p_user uuid, p_ref uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(coalesce(sum(amount), 0), 0)::integer from public.block_ledger
   where user_id = p_user and ref = p_ref and reason in ('post', 'comment', 'like', 'reclaim');
$$;
revoke all on function private.blocks_for(uuid, uuid) from public, anon, authenticated;

-- 출석: 하루 한 번 10, 7일 연속마다 +30 (앱을 열 때 부름)
create function public.check_in()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  w       public.wallets;
  v_got   integer := 0;
  v_bonus integer := 0;
begin
  if v_uid is null or not public.is_account_active() then
    return null;
  end if;
  insert into public.wallets (user_id) values (v_uid) on conflict do nothing;
  select * into w from public.wallets where user_id = v_uid for update;
  if w.last_check_in = v_today then
    return jsonb_build_object('granted', 0, 'bonus', 0, 'streak', w.streak, 'balance', w.balance);
  end if;
  update public.wallets
     set last_check_in = v_today, streak = case when w.last_check_in = v_today - 1 then w.streak + 1 else 1 end
   where user_id = v_uid
  returning * into w;
  v_got := private.give_blocks(v_uid, 10, 'attendance');
  if w.streak % 7 = 0 then
    v_bonus := private.give_blocks(v_uid, 30, 'streak');
  end if;
  return jsonb_build_object('granted', v_got, 'bonus', v_bonus, 'streak', w.streak,
                            'balance', (select balance from public.wallets where user_id = v_uid));
end;
$$;
revoke all on function public.check_in() from public, anon;
grant execute on function public.check_in() to authenticated;

-- 글 · 댓글을 쓰면 (멤버 5명 이상인 Stack, 하루 한도)
create function private.on_post_blocks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select member_count from private.stack_stats where stack_id = new.stack_id), 0) >= 5
     and private.blocks_today(new.author_id, 'post') < 50 then
    perform private.give_blocks(new.author_id, 5, 'post', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_post_blocks() from public, anon, authenticated;
create trigger stack_posts_blocks after insert on public.stack_posts for each row execute function private.on_post_blocks();

create function private.on_comment_blocks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_id is not null
     and coalesce((select member_count from private.stack_stats where stack_id = new.stack_id), 0) >= 5
     and private.blocks_today(new.author_id, 'comment') < 30 then
    perform private.give_blocks(new.author_id, 1, 'comment', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_comment_blocks() from public, anon, authenticated;
create trigger stack_comments_blocks after insert on public.stack_comments for each row execute function private.on_comment_blocks();

-- 좋아요를 받으면 (누른 사람마다 글 하나에 한 번, 가입 3일 넘은 계정, 하루 100까지)
create function private.on_like_blocks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid := (select author_id from public.stack_posts where id = new.post_id);
begin
  if v_author is null or v_author = new.user_id then
    return null;
  end if;
  if not exists (select 1 from public.profiles where id = new.user_id and agreed_at is not null
                    and deletion_scheduled_for is null and created_at <= now() - interval '3 days') then
    return null;
  end if;
  if exists (select 1 from public.block_ledger where user_id = v_author and reason = 'like' and ref = new.post_id and actor = new.user_id) then
    return null;
  end if;
  if private.blocks_today(v_author, 'like') < 100 then
    perform private.give_blocks(v_author, 2, 'like', new.post_id, new.user_id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_like_blocks() from public, anon, authenticated;
create trigger stack_post_likes_blocks after insert on public.stack_post_likes for each row execute function private.on_like_blocks();

-- 지우거나 가리면 그 글 · 댓글로 받은 블록을 돌려받음 (탈퇴로 함께 지워질 때는 그냥 둠)
create function private.on_post_reclaim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.stack_posts := case when tg_op = 'DELETE' then old else new end;
  v integer;
begin
  if tg_op = 'UPDATE' and not (old.hidden_at is null and new.hidden_at is not null) then
    return null;
  end if;
  v := private.blocks_for(r.author_id, r.id);
  if v > 0 then
    perform private.give_blocks(r.author_id, -v, 'reclaim', r.id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_post_reclaim() from public, anon, authenticated;
create trigger stack_posts_reclaim after delete or update of hidden_at on public.stack_posts for each row execute function private.on_post_reclaim();

create function private.on_comment_reclaim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.stack_comments := case when tg_op = 'DELETE' then old else new end;
  v integer;
begin
  if r.author_id is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and not ((not old.deleted and new.deleted) or (not old.hidden and new.hidden)) then
    return null;
  end if;
  v := private.blocks_for(r.author_id, r.id);
  if v > 0 then
    perform private.give_blocks(r.author_id, -v, 'reclaim', r.id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_comment_reclaim() from public, anon, authenticated;
create trigger stack_comments_reclaim after delete or update of deleted, hidden on public.stack_comments for each row execute function private.on_comment_reclaim();

-- ── 상점 ──────────────────────────────────────────────────────────────────
create table public.shop_items (
  id          text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  kind        text not null check (kind in ('frame', 'effect', 'title')),
  name        text not null check (char_length(name) between 1 and 24),
  description text not null default '' check (char_length(description) <= 120),
  price       integer not null check (price between 0 and 1000000),
  sort        integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
grant select on public.shop_items to anon, authenticated;
create policy "상점 물건: 누구나 보기" on public.shop_items for select to anon, authenticated using (true);

create table public.user_items (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  item_id     text not null references public.shop_items (id) on delete cascade,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
grant select on public.user_items to authenticated;
create policy "가진 물건: 내 것만" on public.user_items for select to authenticated using (user_id = (select auth.uid()));

create table public.user_looks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  frame   text references public.shop_items (id) on delete set null,
  effect  text references public.shop_items (id) on delete set null,
  title   text references public.shop_items (id) on delete set null
);
grant select on public.user_looks to anon, authenticated;
create policy "꾸미기: 누구나 보기" on public.user_looks for select to anon, authenticated using (true);

-- 사기 (사고 바로 착용) → 남은 블록
create function public.buy_shop_item(p_item text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  it    public.shop_items;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into it from public.shop_items where id = p_item and active;
  if it.id is null then
    raise exception 'item_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.user_items where user_id = v_uid and item_id = it.id) then
    raise exception 'already_owned' using errcode = 'P0001';
  end if;
  insert into public.wallets (user_id) values (v_uid) on conflict do nothing;
  if (select balance from public.wallets where user_id = v_uid for update) < it.price then
    raise exception 'not_enough_blocks' using errcode = 'P0001';
  end if;
  if it.price > 0 then
    perform private.give_blocks(v_uid, -it.price, 'purchase', null, null, it.id);
  end if;
  insert into public.user_items (user_id, item_id) values (v_uid, it.id);
  perform public.equip_shop_item(it.kind, it.id);
  return (select balance from public.wallets where user_id = v_uid);
end;
$$;
revoke all on function public.buy_shop_item(text) from public, anon;
grant execute on function public.buy_shop_item(text) to authenticated;

-- 착용 · 벗기 (p_item 이 null 이면 벗기)
create function public.equip_shop_item(p_kind text, p_item text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind not in ('frame', 'effect', 'title') then
    raise exception 'invalid_item' using errcode = 'P0001';
  end if;
  if p_item is not null and not exists (
    select 1 from public.user_items ui join public.shop_items s on s.id = ui.item_id
     where ui.user_id = v_uid and ui.item_id = p_item and s.kind = p_kind) then
    raise exception 'item_not_owned' using errcode = 'P0001';
  end if;
  insert into public.user_looks (user_id) values (v_uid) on conflict do nothing;
  update public.user_looks
     set frame = case when p_kind = 'frame' then p_item else frame end,
         effect = case when p_kind = 'effect' then p_item else effect end,
         title = case when p_kind = 'title' then p_item else title end
   where user_id = v_uid;
end;
$$;
revoke all on function public.equip_shop_item(text, text) from public, anon;
grant execute on function public.equip_shop_item(text, text) to authenticated;

-- ── 배지 ──────────────────────────────────────────────────────────────────
create table public.badges (
  id          text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name        text not null check (char_length(name) between 1 and 24),
  description text not null default '' check (char_length(description) <= 160),
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);
grant select on public.badges to anon, authenticated;
create policy "배지: 누구나 보기" on public.badges for select to anon, authenticated using (true);

create table public.user_badges (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  badge_id   text not null references public.badges (id) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
create index user_badges_badge on public.user_badges (badge_id);
grant select on public.user_badges to anon, authenticated;
create policy "받은 배지: 누구나 보기" on public.user_badges for select to anon, authenticated using (true);

-- ── 이벤트 ────────────────────────────────────────────────────────────────
create table public.site_events (
  id           text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  title        text not null check (char_length(title) between 1 and 60),
  summary      text not null default '' check (char_length(summary) <= 160),
  -- 자세한 내용 (줄마다 한 문단)
  body         text not null default '' check (char_length(body) <= 4000),
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  badge_id     text references public.badges (id) on delete set null,
  -- 기간 안에 가입한 사람에게 badge_id 배지
  signup_badge boolean not null default false,
  sort         integer not null default 0,
  created_at   timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
grant select on public.site_events to anon, authenticated;
create policy "이벤트: 누구나 보기" on public.site_events for select to anon, authenticated using (true);

-- 새 계정: 환영 블록 + 지금 열린 가입 배지 이벤트
create function private.on_profile_rewards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.give_blocks(new.id, 100, 'welcome');
  insert into public.user_badges (user_id, badge_id)
  select new.id, e.badge_id from public.site_events e
   where e.signup_badge and e.badge_id is not null
     and now() >= e.starts_at and (e.ends_at is null or now() < e.ends_at)
  on conflict do nothing;
  return null;
end;
$$;
revoke all on function private.on_profile_rewards() from public, anon, authenticated;
create trigger profiles_rewards after insert on public.profiles for each row execute function private.on_profile_rewards();

-- 이름 · 사진 옆 꾸미기 (여러 사람 한 번에, 200명까지): [{id, frame, effect, title, badges: [id...]}]
create function public.looks_of(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select p.id,
           l.frame, l.effect,
           (select s.name from public.shop_items s where s.id = l.title) as title,
           coalesce((select jsonb_agg(ub.badge_id order by b.sort, ub.awarded_at)
                       from public.user_badges ub join public.badges b on b.id = ub.badge_id
                      where ub.user_id = p.id), '[]'::jsonb) as badges
      from public.profiles p
      left join public.user_looks l on l.user_id = p.id
     where p.id = any (p_ids[1:200])
       and (l.user_id is not null or exists (select 1 from public.user_badges ub where ub.user_id = p.id))
  ) x;
$$;
revoke all on function public.looks_of(uuid[]) from public;
grant execute on function public.looks_of(uuid[]) to anon, authenticated;

-- ── 처음 물건 · 배지 · 이벤트 ─────────────────────────────────────────────
insert into public.shop_items (id, kind, name, description, price, sort) values
  ('frame_ring', 'frame', '포인트 링', '포인트 색 한 줄 테두리', 300, 10),
  ('frame_double', 'frame', '이중 링', '두 겹으로 감싼 테두리', 500, 20),
  ('frame_glow', 'frame', '은은한 빛', '사진 둘레로 빛이 번져요', 800, 30),
  ('frame_gold', 'frame', '금빛', '반짝이는 금빛 테두리', 1200, 40),
  ('frame_rainbow', 'frame', '무지개 회전', '여러 색이 천천히 돌아요', 2000, 50),
  ('effect_glow', 'effect', '은은한 빛', '이름 둘레로 빛이 번져요', 400, 10),
  ('effect_shine', 'effect', '반짝임', '이름 위로 빛이 지나가요', 900, 20),
  ('effect_gold', 'effect', '금빛', '금빛으로 반짝이는 이름', 1500, 30),
  ('effect_rainbow', 'effect', '무지개', '여러 색이 흐르는 이름', 2500, 40),
  ('title_dawn', 'title', '새벽 수다러', '', 200, 10),
  ('title_empathy', 'title', '프로 공감러', '', 200, 20),
  ('title_watcher', 'title', '조용한 관찰자', '', 200, 30),
  ('title_comment', 'title', '댓글 장인', '', 300, 40),
  ('title_photo', 'title', '사진 수집가', '', 300, 50),
  ('title_info', 'title', '정보통', '', 300, 60),
  ('title_mood', 'title', '분위기 메이커', '', 300, 70),
  ('title_snow', 'title', '첫눈 같은 사람', '', 400, 80);

insert into public.badges (id, name, description, sort) values
  ('early_member', '초기 멤버', 'Stack 이 막 시작했을 때 함께한 사람', 10);

insert into public.site_events (id, title, summary, body, starts_at, ends_at, badge_id, signup_badge, sort) values
  ('early-member', '초기 멤버 배지',
   '지금부터 한 달 안에 가입하면 ''초기 멤버'' 배지를 드려요.',
   E'Stack 이 막 문을 연 지금 함께해 주셔서 고마워요.\n기간 안에 가입한 모든 분께 ''초기 멤버'' 배지를 드려요. 이미 가입한 분도 받았어요.\n배지는 프로필 · 글 · 댓글 · 채팅 · 메시지 등 이름이 나오는 곳마다 함께 보여요.\n기간이 끝나면 다시는 받을 수 없어요.',
   now(), '2027-01-07 00:00:00+09', 'early_member', true, 10),
  ('shop-open', 'Stack 상점 오픈',
   '활동하며 블록을 모아 프로필 테두리 · 닉네임 효과 · 칭호로 꾸며 보세요.',
   E'모든 분께 시작 블록 100개를 드렸어요.\n매일 출석하면 10블록, 7일 연속이면 30블록을 더 받아요.\n글을 쓰면 5블록, 댓글은 1블록, 내 글에 좋아요를 받으면 2블록이에요. (멤버 5명 이상인 Stack, 하루 한도 있음)\n모은 블록은 상점에서 프로필 테두리 · 닉네임 효과 · 칭호로 바꿀 수 있어요.',
   now(), null, null, false, 20);

-- 지금 있는 계정: 시작 블록 100 · 초기 멤버 배지
select private.give_blocks(id, 100, 'welcome') from public.profiles;
insert into public.user_badges (user_id, badge_id) select id, 'early_member' from public.profiles on conflict do nothing;
