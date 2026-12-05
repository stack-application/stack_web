-- 투표 블록: 글 안에 질문 · 선택지(2~10개) · 여러 개 고르기 · 마감
-- · 투표 내용(질문 · 선택지)은 글 내용(poll 블록 attrs)에 있음: id(uuid) · question · options[{id, text}] · multiple · closed
-- · 고른 것: stack_poll_votes (나만 보임, 누가 무엇을 골랐는지는 아무에게도 안 보임)
-- · 개수: stack_poll_counts (선택지마다 + '*' = 참여한 사람 수, 글을 읽을 수 있으면 보임 · 실시간)
--   지우지 않고 숫자만 고침 (실시간의 지우기 알림은 읽기 정책을 거치지 않아서)
-- · 투표는 vote_poll 로만: 글을 읽을 수 있는 멤버 · 마감 전 · 글에 있는 선택지만 · 하나만 고르는 투표면 하나만. 빈 목록 = 취소

create table public.stack_poll_votes (
  post_id    uuid not null references public.stack_posts (id) on delete cascade,
  poll_id    text not null check (poll_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  option_id  text not null check (option_id ~ '^[a-z0-9]{1,12}$'),
  created_at timestamptz not null default now(),
  primary key (post_id, poll_id, user_id, option_id)
);
create index stack_poll_votes_user on public.stack_poll_votes (user_id);

create table public.stack_poll_counts (
  post_id   uuid not null references public.stack_posts (id) on delete cascade,
  poll_id   text not null,
  option_id text not null,
  count     integer not null default 0 check (count >= 0),
  primary key (post_id, poll_id, option_id)
);

grant select on public.stack_poll_votes to authenticated;
grant select on public.stack_poll_counts to anon, authenticated;

create policy "투표: 내가 고른 것만" on public.stack_poll_votes for select to authenticated
  using (user_id = (select auth.uid()));
-- 글 읽기 정책을 그대로 따름 (읽을 수 있는 글의 개수만)
create policy "투표 개수: 읽을 수 있는 글만" on public.stack_poll_counts for select to anon, authenticated
  using (exists (select 1 from public.stack_posts p where p.id = stack_poll_counts.post_id));

alter publication supabase_realtime add table public.stack_poll_counts;

-- 개수 다시 세기 (그 투표 하나)
create function private.recount_poll(p_post uuid, p_poll text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.stack_poll_counts (post_id, poll_id, option_id, count)
  select p_post, p_poll, v.option_id, count(*)::integer
    from public.stack_poll_votes v
   where v.post_id = p_post and v.poll_id = p_poll
   group by v.option_id
  union all
  select p_post, p_poll, '*', (select count(distinct user_id)::integer from public.stack_poll_votes where post_id = p_post and poll_id = p_poll)
  on conflict (post_id, poll_id, option_id) do update set count = excluded.count
   where public.stack_poll_counts.count is distinct from excluded.count;
  -- 이제 아무도 고르지 않은 선택지는 0 으로
  update public.stack_poll_counts c set count = 0
   where c.post_id = p_post and c.poll_id = p_poll and c.option_id <> '*' and c.count <> 0
     and not exists (select 1 from public.stack_poll_votes v where v.post_id = p_post and v.poll_id = p_poll and v.option_id = c.option_id);
end;
$$;
revoke all on function private.recount_poll(uuid, text) from public, anon, authenticated;

create function private.on_poll_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  -- 글이 지워져 함께 지워질 때는 셀 필요 없음
  for r in select distinct post_id, poll_id from (select * from old_rows) x
            where exists (select 1 from public.stack_posts p where p.id = x.post_id) loop
    perform private.recount_poll(r.post_id, r.poll_id);
  end loop;
  return null;
end;
$$;
revoke all on function private.on_poll_vote() from public, anon, authenticated;
-- 탈퇴 등으로 고른 것이 지워지면 개수도 맞춤 (투표 함수는 직접 다시 셈)
create trigger stack_poll_votes_deleted after delete on public.stack_poll_votes
  referencing old table as old_rows
  for each statement execute function private.on_poll_vote();

create function public.vote_poll(p_post uuid, p_poll text, p_options text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_p    public.stack_posts;
  v_poll jsonb;
  v_ids  text[];
  v_pick text[] := array(select distinct x from unnest(coalesce(p_options, array[]::text[])) x);
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_p from public.stack_posts where id = p_post;
  if v_p.id is null or v_p.hidden_at is not null or not public.can_read_board(v_p.board_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_p.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = v_p.stack_id and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if p_poll is null or p_poll !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'poll_not_found' using errcode = 'P0002';
  end if;
  v_poll := jsonb_path_query_first(v_p.content, 'strict $.** ? (@.type == "poll" && @.attrs.id == $id)', jsonb_build_object('id', p_poll));
  if v_poll is null then
    raise exception 'poll_not_found' using errcode = 'P0002';
  end if;
  if coalesce((v_poll #>> '{attrs,closed}')::boolean, false) then
    raise exception 'poll_closed' using errcode = 'P0001';
  end if;
  select array_agg(o ->> 'id') into v_ids
    from jsonb_array_elements(case when jsonb_typeof(v_poll #> '{attrs,options}') = 'array' then v_poll #> '{attrs,options}' else '[]'::jsonb end) o;
  if not (v_pick <@ coalesce(v_ids, array[]::text[]))
     or (cardinality(v_pick) > 1 and not coalesce((v_poll #>> '{attrs,multiple}')::boolean, false)) then
    raise exception 'invalid_vote' using errcode = 'P0001';
  end if;

  delete from public.stack_poll_votes where post_id = p_post and poll_id = p_poll and user_id = v_uid;
  insert into public.stack_poll_votes (post_id, poll_id, user_id, option_id)
  select p_post, p_poll, v_uid, x from unnest(v_pick) x;
  perform private.recount_poll(p_post, p_poll);
end;
$$;
revoke all on function public.vote_poll(uuid, text, text[]) from public, anon;
grant execute on function public.vote_poll(uuid, text, text[]) to authenticated;

-- 검색용 본문 글자: 투표 질문 · 선택지도
create or replace function private.doc_text(p_doc jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(string_agg(x, ' '), ''), 20000)
    from (
      select t #>> '{}' as x from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.**.text') t
      union all
      select '@' || (l #>> '{}') from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.** ? (@.type == "mention").attrs.label') l
      union all
      select q #>> '{}' from jsonb_path_query(coalesce(p_doc, '{}'::jsonb), 'strict $.** ? (@.type == "poll").attrs.question') q
    ) s;
$$;
