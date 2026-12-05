-- 글 저장(북마크): 나중에 볼 글을 모아 둠 (나만 보임)
-- · 저장은 toggle_post_bookmark 로만: 읽을 수 있는(가리지 않은) 글만, 2000개까지
-- · 목록은 글 읽기 정책을 그대로 거침 (못 읽게 된 글은 목록에 안 나옴). 글 · 계정이 지워지면 함께 지워짐

create table public.post_bookmarks (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  post_id    uuid not null references public.stack_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index post_bookmarks_recent on public.post_bookmarks (user_id, created_at desc);
create index post_bookmarks_post on public.post_bookmarks (post_id);

grant select on public.post_bookmarks to authenticated;
create policy "글 저장: 내 것만" on public.post_bookmarks for select to authenticated
  using (user_id = (select auth.uid()));

create function public.toggle_post_bookmark(p_post uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_p   public.stack_posts;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.post_bookmarks where user_id = v_uid and post_id = p_post;
  if found then
    return false;
  end if;
  select * into v_p from public.stack_posts where id = p_post;
  if v_p.id is null or v_p.hidden_at is not null or not public.can_read_board(v_p.board_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.post_bookmarks where user_id = v_uid) >= 2000 then
    raise exception 'bookmark_limit' using errcode = 'P0001';
  end if;
  insert into public.post_bookmarks (user_id, post_id) values (v_uid, p_post);
  return true;
end;
$$;
revoke all on function public.toggle_post_bookmark(uuid) from public, anon;
grant execute on function public.toggle_post_bookmark(uuid) to authenticated;
