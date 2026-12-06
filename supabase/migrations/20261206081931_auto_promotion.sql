-- ─────────────────────────────────────────────────────────────────────────────
-- 자동 등업
--
-- · stack_promotion_rules: 클래스마다 규칙 하나 — 가입 며칠 · 방문 몇 번(하루 한 번) · 글 몇 개 · 댓글 몇 개 (0 = 안 봄, 모두 채워야)
--   replace_lower: 이 클래스가 되면 등업 규칙이 있는 더 낮은 클래스는 뺌 (새싹 → 정회원)
-- · stack_member_visits: 멤버마다 방문한 날 수 (mark_stack_read 가 한국 날짜로 하루 한 번 셈)
-- · private.stack_promotion_done: 한 번 올려 준 클래스는 기록 → 운영진이 뺀 뒤 다시 저절로 들어가지 않음
-- · 검사 때: 방문한 날이 늘 때 · 글 · 댓글을 쓸 때 · 가입할 때 (그 사람만), 규칙을 저장할 때 (모든 멤버)
-- · 올라가면 알림 'promoted' (보낸 사람 없음 = Stack, 한 번에 여럿 올라가면 가장 높은 것만)
-- · 운영 기록: 규칙 바꾸기만 남김 (저절로 주는 클래스는 남기지 않음)
-- ─────────────────────────────────────────────────────────────────────────────

create table public.stack_promotion_rules (
  id            uuid primary key default gen_random_uuid(),
  stack_id      uuid not null references public.stacks (id) on delete cascade,
  class_id      uuid not null,
  min_days      integer not null default 0 check (min_days between 0 and 3650),
  min_visits    integer not null default 0 check (min_visits between 0 and 10000),
  min_posts     integer not null default 0 check (min_posts between 0 and 10000),
  min_comments  integer not null default 0 check (min_comments between 0 and 100000),
  replace_lower boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (stack_id, class_id),
  foreign key (stack_id, class_id) references public.stack_classes (stack_id, id) on delete cascade
);
create index stack_promotion_rules_class on public.stack_promotion_rules (class_id);

grant select on public.stack_promotion_rules to anon, authenticated;
create policy "등업 규칙: 누구나 보기" on public.stack_promotion_rules for select to anon, authenticated using (true);

create table public.stack_member_visits (
  stack_id   uuid not null,
  user_id    uuid not null,
  visit_days integer not null default 0,
  last_visit date,
  primary key (stack_id, user_id),
  foreign key (stack_id, user_id) references public.stack_members (stack_id, user_id) on delete cascade
);
grant select on public.stack_member_visits to authenticated;
create policy "방문 수: 내 것만" on public.stack_member_visits for select to authenticated
  using (user_id = (select auth.uid()));

create table private.stack_promotion_done (
  stack_id uuid not null,
  user_id  uuid not null,
  class_id uuid not null,
  done_at  timestamptz not null default now(),
  primary key (stack_id, user_id, class_id),
  foreign key (stack_id, user_id) references public.stack_members (stack_id, user_id) on delete cascade,
  foreign key (stack_id, class_id) references public.stack_classes (stack_id, id) on delete cascade
);
create index stack_promotion_done_class on private.stack_promotion_done (class_id);

-- ── 알림 'promoted' ──
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'welcome', 'promoted', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message'));
alter table public.notification_prefs drop constraint notification_prefs_push_kinds_check;
alter table public.notification_prefs add constraint notification_prefs_push_kinds_check check (push_kinds <@ array['comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'welcome', 'promoted', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']);
alter table public.notification_prefs alter column push_kinds set default array['comment', 'reply', 'mention', 'join_request', 'join_approved', 'promoted', 'report'];
update public.notification_prefs
   set push_kinds = array(select distinct k from unnest(push_kinds || array['promoted']) k order by k)
 where 'join_approved' = any (push_kinds);

create or replace function public.set_push_kinds(p_kinds text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kinds is null or not (p_kinds <@ array['comment', 'reply', 'mention', 'tagged', 'join_request', 'join_approved', 'welcome', 'promoted', 'report', 'post_like', 'notice', 'friend_request', 'friend_accepted', 'message']) then
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;
  insert into public.notification_prefs (user_id, push_kinds, updated_at)
  values ((select auth.uid()), array(select distinct k from unnest(p_kinds) k order by k), now())
  on conflict (user_id) do update set push_kinds = excluded.push_kinds, updated_at = now();
end;
$$;

-- ── 검사해서 올려 주기 (p_user 가 없으면 모든 멤버) — 올려 준 수 ──
create function private.apply_promotions(p_stack uuid, p_user uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       record;
  v_n     integer := 0;
  v_rows  integer;
  v_best  jsonb := '{}'::jsonb;
  v_key   text;
begin
  if not exists (select 1 from public.stack_promotion_rules where stack_id = p_stack)
     or exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    return 0;
  end if;
  -- 저절로 주는 클래스는 운영 기록에 남기지 않음 (audit_member_classes 가 봄)
  perform set_config('stack.auto_promotion', '1', true);

  for r in
    with members as (
      select m.user_id, m.joined_at, coalesce(v.visit_days, 0) as visits,
             (select count(*) from public.stack_posts p where p.author_id = m.user_id and p.stack_id = p_stack) as posts,
             (select count(*) from public.stack_comments c where c.author_id = m.user_id and c.stack_id = p_stack and not c.deleted) as comments
        from public.stack_members m
        join public.profiles pf on pf.id = m.user_id and pf.agreed_at is not null and pf.deletion_scheduled_for is null
        left join public.stack_member_visits v on v.stack_id = m.stack_id and v.user_id = m.user_id
       where m.stack_id = p_stack and (p_user is null or m.user_id = p_user)
    )
    select ru.class_id, ru.replace_lower, c.position, c.name, mb.user_id
      from public.stack_promotion_rules ru
      join public.stack_classes c on c.id = ru.class_id
      cross join members mb
     where ru.stack_id = p_stack
       and mb.joined_at <= now() - make_interval(days => ru.min_days)
       and mb.visits >= ru.min_visits
       and mb.posts >= ru.min_posts
       and mb.comments >= ru.min_comments
       and not exists (select 1 from private.stack_promotion_done d
                        where d.stack_id = p_stack and d.user_id = mb.user_id and d.class_id = ru.class_id)
     order by c.position asc
  loop
    insert into private.stack_promotion_done (stack_id, user_id, class_id) values (p_stack, r.user_id, r.class_id)
    on conflict do nothing;
    insert into public.stack_member_classes (stack_id, user_id, class_id) values (p_stack, r.user_id, r.class_id)
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    -- 이미 가진 클래스면 (운영진이 먼저 줬으면) 그대로 두고 알리지 않음
    continue when v_rows = 0;
    v_n := v_n + 1;
    if r.replace_lower then
      delete from public.stack_member_classes mc
       using public.stack_promotion_rules lr, public.stack_classes lc
       where mc.stack_id = p_stack and mc.user_id = r.user_id
         and lr.stack_id = p_stack and lr.class_id = mc.class_id
         and lc.id = mc.class_id and lc.position < r.position;
    end if;
    -- 사람마다 가장 높은 것만 알림 (낮은 것부터 돌므로 마지막이 가장 높음)
    v_best := v_best || jsonb_build_object(r.user_id::text, r.name);
  end loop;

  for v_key in select jsonb_object_keys(v_best) loop
    perform private.notify(v_key::uuid, 'promoted', p_stack, null, null, null, v_best ->> v_key);
  end loop;

  perform set_config('stack.auto_promotion', '', true);
  return v_n;
end;
$$;
revoke all on function private.apply_promotions(uuid, uuid) from public, anon, authenticated;

-- 저절로 준 클래스는 운영 기록에 남기지 않음
create or replace function private.audit_member_classes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.stack_member_classes := case when tg_op = 'DELETE' then old else new end;
begin
  if r.user_id is not distinct from (select auth.uid()) or current_setting('stack.auto_promotion', true) = '1' then
    return null;
  end if;
  perform private.audit(r.stack_id, case when tg_op = 'DELETE' then 'member.class_remove' else 'member.class_add' end, r.user_id,
                        jsonb_build_object('class', (select name from public.stack_classes where id = r.class_id)));
  return null;
end;
$$;

-- ── 언제 검사하나 ──
-- 글 · 댓글을 쓸 때
create function private.on_activity_promote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_id is not null then
    perform private.apply_promotions(new.stack_id, new.author_id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_activity_promote() from public, anon, authenticated;
create trigger stack_posts_promote after insert on public.stack_posts for each row execute function private.on_activity_promote();
create trigger stack_comments_promote after insert on public.stack_comments for each row execute function private.on_activity_promote();

-- 가입할 때 (조건이 모두 0 이면 가입하자마자)
create function private.on_member_promote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.apply_promotions(new.stack_id, new.user_id);
  return null;
end;
$$;
revoke all on function private.on_member_promote() from public, anon, authenticated;
create trigger stack_members_promote after insert on public.stack_members for each row execute function private.on_member_promote();

-- 방문: Stack 에 들어갈 때 · 나올 때 부르는 mark_stack_read 가 한국 날짜로 하루 한 번 셈 (날이 늘면 검사 — 가입 며칠도 이때)
create or replace function public.mark_stack_read(p_stack uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_rows  integer;
begin
  if v_uid is null or not public.is_account_active() then
    return;
  end if;
  if not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = v_uid) then
    return;
  end if;
  insert into public.stack_reads (user_id, stack_id, read_at) values (v_uid, p_stack, now())
  on conflict (user_id, stack_id) do update set read_at = excluded.read_at;

  insert into public.stack_member_visits as v (stack_id, user_id, visit_days, last_visit) values (p_stack, v_uid, 1, v_today)
  on conflict (stack_id, user_id) do update set visit_days = v.visit_days + 1, last_visit = v_today
   where v.last_visit is distinct from v_today;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    perform private.apply_promotions(p_stack, v_uid);
  end if;
end;
$$;

-- ── 규칙 저장 (한 번에): [{class_id, min_days, min_visits, min_posts, min_comments, replace_lower}] ──
--   클래스 관리 권한. 운영진이 아니면 내 최고 클래스 이상을 주는 규칙은 손댈 수 없음 (그대로 있어야 함)
--   저장하면 지금 멤버 모두 검사 → 올려 준 수
create function public.save_stack_promotions(p_stack uuid, p_rules jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_admin boolean;
  v_top   integer;
  v_el    jsonb;
  v_key   text;
  v_old   text;
  v_new   text;
begin
  if not public.is_account_active() or not public.has_stack_permission(p_stack, 'manage_classes') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'array' or jsonb_array_length(p_rules) > 30 then
    raise exception 'invalid_promotion' using errcode = 'P0001';
  end if;
  for v_el in select value from jsonb_array_elements(p_rules) loop
    if jsonb_typeof(v_el) is distinct from 'object' or jsonb_typeof(v_el -> 'class_id') is distinct from 'string' then
      raise exception 'invalid_promotion' using errcode = 'P0001';
    end if;
    foreach v_key in array array['min_days', 'min_visits', 'min_posts', 'min_comments'] loop
      if jsonb_typeof(v_el -> v_key) is distinct from 'number' or (v_el ->> v_key)::numeric <> trunc((v_el ->> v_key)::numeric) then
        raise exception 'invalid_promotion' using errcode = 'P0001';
      end if;
    end loop;
    if jsonb_typeof(v_el -> 'replace_lower') is distinct from 'boolean' then
      raise exception 'invalid_promotion' using errcode = 'P0001';
    end if;
    if (v_el ->> 'min_days')::numeric not between 0 and 3650 or (v_el ->> 'min_visits')::numeric not between 0 and 10000
       or (v_el ->> 'min_posts')::numeric not between 0 and 10000 or (v_el ->> 'min_comments')::numeric not between 0 and 100000 then
      raise exception 'invalid_promotion' using errcode = 'P0001';
    end if;
  end loop;
  if (select count(distinct e ->> 'class_id') from jsonb_array_elements(p_rules) e) <> jsonb_array_length(p_rules) then
    raise exception 'duplicate_promotion' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rules) e
     where not exists (select 1 from public.stack_classes c where c.stack_id = p_stack and c.id::text = e ->> 'class_id')
  ) then
    raise exception 'invalid_class' using errcode = 'P0001';
  end if;

  v_admin := coalesce(private.stack_role(p_stack, v_uid), '') in ('owner', 'admin');
  if not v_admin then
    v_top := private.stack_rank(p_stack, v_uid);
    -- 내 최고 클래스 이상을 주는 규칙: 지금 것과 새 것이 똑같아야
    select coalesce(string_agg(concat_ws(':', r.class_id, r.min_days, r.min_visits, r.min_posts, r.min_comments, r.replace_lower), ',' order by r.class_id), '')
      into v_old
      from public.stack_promotion_rules r join public.stack_classes c on c.id = r.class_id
     where r.stack_id = p_stack and c.position >= v_top;
    select coalesce(string_agg(concat_ws(':', c.id, (e ->> 'min_days')::integer, (e ->> 'min_visits')::integer, (e ->> 'min_posts')::integer,
                                         (e ->> 'min_comments')::integer, (e ->> 'replace_lower')::boolean), ',' order by c.id), '')
      into v_new
      from jsonb_array_elements(p_rules) e join public.stack_classes c on c.stack_id = p_stack and c.id::text = e ->> 'class_id'
     where c.position >= v_top;
    if v_old <> v_new then
      raise exception 'rank_too_low' using errcode = '42501';
    end if;
  end if;

  delete from public.stack_promotion_rules
   where stack_id = p_stack and class_id::text not in (select e ->> 'class_id' from jsonb_array_elements(p_rules) e);

  insert into public.stack_promotion_rules as r (stack_id, class_id, min_days, min_visits, min_posts, min_comments, replace_lower)
  select p_stack, (e ->> 'class_id')::uuid, (e ->> 'min_days')::integer, (e ->> 'min_visits')::integer,
         (e ->> 'min_posts')::integer, (e ->> 'min_comments')::integer, (e ->> 'replace_lower')::boolean
    from jsonb_array_elements(p_rules) e
  on conflict (stack_id, class_id) do update
     set min_days = excluded.min_days, min_visits = excluded.min_visits, min_posts = excluded.min_posts,
         min_comments = excluded.min_comments, replace_lower = excluded.replace_lower
   where (r.min_days, r.min_visits, r.min_posts, r.min_comments, r.replace_lower)
         is distinct from (excluded.min_days, excluded.min_visits, excluded.min_posts, excluded.min_comments, excluded.replace_lower);

  return private.apply_promotions(p_stack);
end;
$$;
revoke all on function public.save_stack_promotions(uuid, jsonb) from public, anon;
grant execute on function public.save_stack_promotions(uuid, jsonb) to authenticated;

-- 내 등업 진행 (이 Stack 멤버만): 가입한 때 · 방문한 날 · 글 · 댓글 수
create function public.my_promotion_progress(p_stack uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'joined_at', m.joined_at,
           'visits', coalesce((select v.visit_days from public.stack_member_visits v where v.stack_id = p_stack and v.user_id = m.user_id), 0),
           'posts', (select count(*) from public.stack_posts p where p.author_id = m.user_id and p.stack_id = p_stack),
           'comments', (select count(*) from public.stack_comments c where c.author_id = m.user_id and c.stack_id = p_stack and not c.deleted),
           'done', coalesce((select jsonb_agg(d.class_id) from private.stack_promotion_done d where d.stack_id = p_stack and d.user_id = m.user_id), '[]'::jsonb))
    from public.stack_members m
   where m.stack_id = p_stack and m.user_id = (select auth.uid());
$$;
revoke all on function public.my_promotion_progress(uuid) from public, anon;
grant execute on function public.my_promotion_progress(uuid) to authenticated;

-- ── 운영 기록: 규칙 만들기 · 바꾸기 · 지우기 ──
create function private.audit_promotions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.stack_promotion_rules := case when tg_op = 'DELETE' then old else new end;
begin
  perform private.audit(r.stack_id,
                        case tg_op when 'INSERT' then 'promotion.add' when 'UPDATE' then 'promotion.update' else 'promotion.remove' end,
                        null,
                        jsonb_build_object('class', (select name from public.stack_classes where id = r.class_id)));
  return null;
end;
$$;
revoke all on function private.audit_promotions() from public, anon, authenticated;
create trigger stack_promotion_rules_audit after insert or update or delete on public.stack_promotion_rules
  for each row execute function private.audit_promotions();

-- ── 기기 알림 문구: 등업 ──
CREATE OR REPLACE FUNCTION public.push_job(p_secret text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  n        public.notifications;
  v_base   text := (select value from private.config where key = 'project_url');
  v_actor  text;
  v_stack  public.stacks;
  v_post   text;
  v_count  integer := 1;
  v_people integer := 1;
  v_line   text;
  v_body   text;
  v_url    text;
  v_tag    text;
  v_icon   text;
  v_lines  text[];
  v_avatar jsonb;
  v_who    public.profiles;
  v_wait   double precision;
begin
  if not private.push_secret_ok(p_secret) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into n from public.notifications where id = p_id;
  -- 이미 읽었거나 오래된 알림은 보내지 않음
  if n.id is null or n.read_at is not null or n.created_at < now() - interval '1 hour' then
    return null;
  end if;
  if exists (select 1 from public.notification_prefs where user_id = n.user_id and not (n.kind = any (push_kinds))) then
    return null;
  end if;
  -- 메시지: 보낸 뒤 2.5초까지 기다렸다가, 그사이 받는 사람이 대화를 보고 있어 읽었으면(알림이 지워짐) 보내지 않음
  if n.kind = 'message' then
    v_wait := extract(epoch from (n.created_at + interval '2.5 seconds' - clock_timestamp()));
    if v_wait > 0 then
      perform pg_sleep(least(v_wait, 3));
    end if;
    if not exists (select 1 from public.notifications where id = p_id and read_at is null) then
      return null;
    end if;
  end if;
  select display_name into v_actor from public.profiles where id = n.actor_id;
  v_actor := coalesce(v_actor, '누군가');
  select * into v_stack from public.stacks where id = n.stack_id;
  select title into v_post from public.stack_posts where id = n.post_id;

  -- 같은 글의 안 읽은 알림 (합쳐 보여 줌)
  if n.post_id is not null and n.kind in ('comment', 'reply', 'mention') then
    select count(*), count(distinct actor_id) into v_count, v_people
      from public.notifications
     where user_id = n.user_id and post_id = n.post_id and kind in ('comment', 'reply', 'mention') and read_at is null and created_at <= n.created_at;
  end if;

  v_line := case
    when n.kind = 'tagged' and n.comment_id is not null then v_actor || '님이 댓글에서 나를 불렀어요'
    when n.kind = 'tagged' then v_actor || '님이 글에서 나를 불렀어요'
    when n.post_id is not null and v_people > 1 then v_actor || '님 외 ' || (v_people - 1) || '명이 댓글을 남겼어요'
    when n.post_id is not null and v_count > 1 then v_actor || '님이 댓글 ' || v_count || '개를 남겼어요'
    when n.kind = 'comment' then v_actor || '님이 내 글에 댓글을 남겼어요'
    when n.kind = 'reply' then v_actor || '님이 내 댓글에 답글을 남겼어요'
    when n.kind = 'mention' then v_actor || '님이 나에게 답글을 남겼어요'
    when n.kind = 'join_request' then v_actor || '님이 가입을 신청했어요'
    when n.kind = 'join_approved' then '가입이 승인됐어요'
    when n.kind = 'welcome' then '환영해요! ' || coalesce(v_stack.name, 'Stack') || ' 의 새 멤버가 됐어요'
    when n.kind = 'promoted' then '등업했어요! 이제 ''' || n.excerpt || ''' 클래스예요'
    when n.kind = 'report' then '새 신고가 들어왔어요'
    when n.kind = 'post_like' and n.extra > 0 then v_actor || '님 외 ' || n.extra || '명이 내 글을 좋아해요'
    when n.kind = 'post_like' then v_actor || '님이 내 글을 좋아해요'
    when n.kind = 'notice' then '새 공지가 올라왔어요'
    when n.kind = 'friend_request' then v_actor || '님이 친구 요청을 보냈어요'
    when n.kind = 'friend_accepted' then v_actor || '님과 친구가 됐어요'
    when n.kind = 'message' then case when n.excerpt <> '' then n.excerpt else '메시지를 보냈어요' end
  end;
  -- 상대가 쓴 말 다음 줄에 어느 글인지 "글:" 로 따로 (글 제목을 상대의 말로 헷갈리지 않게)
  v_lines := array[v_line];
  if n.kind in ('comment', 'reply', 'mention') then
    v_lines := v_lines || case when n.excerpt <> '' then n.excerpt else '(사진)' end;
  elsif n.excerpt <> '' and n.kind not in ('message', 'welcome', 'promoted') then
    v_lines := v_lines || n.excerpt;
  end if;
  if v_post is not null then
    v_lines := v_lines || ('글: ' || left(v_post, 60));
  end if;
  v_body := left(array_to_string(v_lines, E'\n'), 300);

  v_url := case
    when n.kind = 'message' then 'messages/' || coalesce((select handle from public.profiles where id = n.actor_id), '')
    when n.kind = 'friend_request' then 'friends'
    when n.kind = 'friend_accepted' then 'u/' || coalesce((select handle from public.profiles where id = n.actor_id), '')
    when n.kind in ('comment', 'reply', 'mention', 'tagged', 'post_like', 'notice') then 's/' || v_stack.slug || '/p/' || n.post_id
    when n.kind = 'join_request' then 's/' || v_stack.slug || '/settings/members'
    when n.kind = 'report' and exists (select 1 from private.site_admins where user_id = n.user_id) then 'admin'
    when n.kind = 'report' then 's/' || v_stack.slug || '/settings/reports'
    else 's/' || v_stack.slug
  end;
  v_tag := case when n.kind = 'message' then 'msg-' || n.actor_id when n.post_id is not null and n.kind in ('comment', 'reply', 'mention') then 'post-' || n.post_id else 'n-' || n.id end;
  -- 보낸 사람 사진, 없으면 Stack 로고
  v_icon := case when n.kind not in ('join_approved', 'notice') and n.actor_id is not null then private.avatar_url_of(n.actor_id) end;
  if v_icon is null and v_stack.logo_path is not null then
    v_icon := v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path;
  end if;
  -- 알림 그림 모양: 사람은 원형, Stack 은 둥근 사각형 (서비스 워커가 깎아서 띄움). 사진이 없으면 첫 글자 + 색
  select * into v_who from public.profiles where id = n.actor_id;
  v_avatar := case
    when n.kind not in ('join_approved', 'notice') and v_who.id is not null then jsonb_build_object(
      'shape', 'circle',
      'url', private.avatar_url_of(v_who.id),
      'letter', upper(left(btrim(v_who.display_name), 1)),
      'color', '#4169FF')
    else jsonb_build_object(
      'shape', 'rounded',
      'url', case when v_stack.logo_path is not null then v_base || '/storage/v1/object/public/stack-logos/' || v_stack.logo_path end,
      'letter', upper(left(btrim(coalesce(v_stack.name, 'S')), 1)),
      'color', coalesce(v_stack.logo_color, '#83A1F3'))
  end;

  return jsonb_build_object(
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_public' limit 1),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'stack_vapid_private' limit 1),
    'subject', coalesce((select value from private.config where key = 'push_subject'), v_base),
    -- 예전 함수용
    'title', case when n.kind = 'message' then v_actor else coalesce(v_stack.name, 'Stack') end,
    'body', v_body,
    'url', v_url,
    'tag', v_tag,
    -- 서비스 워커에 그대로 가는 내용
    'payload', jsonb_build_object(
      'title', case when n.kind = 'message' then v_actor else coalesce(v_stack.name, 'Stack') end,
      'body', v_body,
      'url', v_url,
      'tag', v_tag,
      'icon', v_icon,
      'avatar', v_avatar,
      'read', jsonb_build_object('endpoint', v_base || '/functions/v1/push', 'id', n.id, 'token', private.push_sign(n.id))
    ),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                        from public.push_subscriptions s where s.user_id = n.user_id), '[]'::jsonb)
  );
end;
$function$;
