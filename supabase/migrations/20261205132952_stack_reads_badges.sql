-- 사이드바 배지 · 글 알림 읽음
-- · stack_reads: Stack 마다 내가 마지막으로 본 때 (들어갈 때 · 나올 때 mark_stack_read). 가입하면 그때로 시작
-- · my_stack_badges(): 가입한 Stack 마다 새 글 수(그 뒤 남이 쓴 · 내가 읽을 수 있는 · 가리지 않은 글, 99개까지)
--   와 나를 부른 수(안 읽은 댓글 · 답글 · 언급 알림)
-- · mark_post_notifications_read(p_post): 글을 열면 그 글의 내 알림을 읽음으로 (신고 알림은 처리해야 하니 그대로)

create table public.stack_reads (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  stack_id uuid not null references public.stacks (id) on delete cascade,
  read_at  timestamptz not null default now(),
  primary key (user_id, stack_id)
);
create index stack_reads_stack on public.stack_reads (stack_id);
grant select on public.stack_reads to authenticated;
create policy "마지막으로 본 때: 내 것만" on public.stack_reads for select to authenticated
  using (user_id = (select auth.uid()));

-- 지금 멤버들은 지금부터 (예전 글이 한꺼번에 새 글로 잡히지 않게)
insert into public.stack_reads (user_id, stack_id, read_at)
select user_id, stack_id, now() from public.stack_members
on conflict do nothing;

-- 가입하면 그때부터
create function private.on_member_reads()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.stack_reads (user_id, stack_id, read_at) values (new.user_id, new.stack_id, now())
  on conflict (user_id, stack_id) do update set read_at = excluded.read_at;
  return null;
end;
$$;
revoke all on function private.on_member_reads() from public, anon, authenticated;
create trigger stack_members_reads after insert on public.stack_members
  for each row execute function private.on_member_reads();

create function public.mark_stack_read(p_stack uuid)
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
  if not exists (select 1 from public.stack_members where stack_id = p_stack and user_id = v_uid) then
    return;
  end if;
  insert into public.stack_reads (user_id, stack_id, read_at) values (v_uid, p_stack, now())
  on conflict (user_id, stack_id) do update set read_at = excluded.read_at;
end;
$$;
revoke all on function public.mark_stack_read(uuid) from public, anon;
grant execute on function public.mark_stack_read(uuid) to authenticated;

create function public.my_stack_badges()
returns table (stack_id uuid, new_posts integer, mentions integer)
language sql
stable
security definer
set search_path = ''
as $$
  select sm.stack_id,
         (select count(*)::integer from (
            select 1 from public.stack_posts p
             where p.stack_id = sm.stack_id
               and p.created_at > coalesce(r.read_at, sm.joined_at)
               and p.author_id <> sm.user_id
               and p.hidden_at is null
               and private.user_can_read_board(p.board_id, sm.user_id)
             limit 99) x),
         (select count(*)::integer from public.notifications n
           where n.user_id = sm.user_id and n.stack_id = sm.stack_id and n.read_at is null
             and n.kind in ('comment', 'reply', 'mention'))
    from public.stack_members sm
    left join public.stack_reads r on r.user_id = sm.user_id and r.stack_id = sm.stack_id
   where sm.user_id = (select auth.uid());
$$;
revoke all on function public.my_stack_badges() from public, anon;
grant execute on function public.my_stack_badges() to authenticated;

create function public.mark_post_notifications_read(p_post uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if (select auth.uid()) is null then
    return 0;
  end if;
  update public.notifications set read_at = now()
   where user_id = (select auth.uid()) and post_id = p_post and read_at is null and kind <> 'report';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.mark_post_notifications_read(uuid) from public, anon;
grant execute on function public.mark_post_notifications_read(uuid) to authenticated;
