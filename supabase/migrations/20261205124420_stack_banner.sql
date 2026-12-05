-- Stack 배너 (가로로 긴 대표 사진, GIF 도): 기본 정보 설정에서 올림 → 사이드바 머리 · 탐색 카드 · 링크 미리보기
-- · 파일은 stack-banners 버킷 "<stack id>/<uuid>.webp|jpg|png|gif" (8MB 까지. GIF 는 움직임을 살리려 자르지 않고 그대로)
-- · 올리기 · 바꾸기 · 지우기는 기본 정보 권한(manage_info), 삭제 예정이면 막음
-- · 바꾸거나 지우면 예전 파일, Stack 이 지워지면 폴더 전체를 삭제 목록으로

alter table public.stacks
  add column banner_path text check (banner_path is null or banner_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$');
grant select (banner_path) on public.stacks to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stack-banners', 'stack-banners', true, 8388608, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

/** 이 경로의 Stack 에서 기본 정보를 고칠 수 있는지 (저장소 정책용) */
create function public.can_edit_stack_banner_path(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$' then
    return false;
  end if;
  return public.is_account_active()
     and exists (select 1 from public.stacks where id = split_part(p_name, '/', 1)::uuid and deletion_scheduled_for is null)
     and public.has_stack_permission(split_part(p_name, '/', 1)::uuid, 'manage_info');
end;
$$;
revoke all on function public.can_edit_stack_banner_path(text) from public, anon;
grant execute on function public.can_edit_stack_banner_path(text) to authenticated;

create policy "Stack 배너: 기본 정보 권한이 있으면 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'stack-banners' and public.can_edit_stack_banner_path(name));
create policy "Stack 배너: 기본 정보 권한이 있으면 지우기"
  on storage.objects for delete to authenticated
  using (bucket_id = 'stack-banners' and public.can_edit_stack_banner_path(name));
create policy "Stack 배너: 기본 정보 권한이 있으면 보기"
  on storage.objects for select to authenticated
  using (bucket_id = 'stack-banners' and public.can_edit_stack_banner_path(name));

create function public.set_stack_banner(p_stack uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  if (select auth.uid()) is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select banner_path into v_old from public.stacks where id = p_stack and deletion_scheduled_for is null;
  if not found then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not public.has_stack_permission(p_stack, 'manage_info') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_path is not null and p_path is distinct from v_old then
    if p_path !~ ('^' || p_stack::text || '/[0-9a-f-]{36}\.(webp|jpg|png|gif)$')
       or not exists (select 1 from storage.objects where bucket_id = 'stack-banners' and name = p_path) then
      raise exception 'invalid_banner' using errcode = 'P0001';
    end if;
  end if;
  update public.stacks set banner_path = p_path where id = p_stack;
  if v_old is not null and v_old is distinct from p_path then
    perform private.enqueue_storage_deletion('stack-banners', array[v_old]);
  end if;
end;
$$;
revoke all on function public.set_stack_banner(uuid, text) from public, anon;
grant execute on function public.set_stack_banner(uuid, text) to authenticated;

-- Stack 이 지워지면(어느 길로든) 배너 폴더도 정리
create or replace function private.stacks_release_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.enqueue_storage_deletion('stack-media', array(
    select o.name from storage.objects o
     where o.bucket_id = 'stack-media' and o.name like old.id::text || '/%'
  ));
  perform private.enqueue_storage_deletion('stack-banners', array(
    select o.name from storage.objects o
     where o.bucket_id = 'stack-banners' and o.name like old.id::text || '/%'
  ));
  return null;
end;
$$;

-- 탐색: 배너도 (반환 모양이 바뀌어 새로 만듦)
drop function public.explore_stacks(text, text, integer, integer);
create function public.explore_stacks(p_sort text default 'popular', p_query text default '', p_offset integer default 0, p_limit integer default 24)
returns table (
  id uuid, slug text, name text, description text, logo_path text, logo_color text, banner_path text, join_mode text,
  member_count integer, post_count integer, last_post_at timestamptz, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select replace(replace(replace(left(btrim(coalesce(p_query, '')), 40), '\', '\\'), '%', '\%'), '_', '\_') as t
  )
  select s.id, s.slug, s.name, s.description, s.logo_path, s.logo_color, s.banner_path, s.join_mode,
         coalesce(st.member_count, 0), coalesce(st.post_count, 0), st.last_post_at, s.created_at
    from public.stacks s
    left join public.stack_stats st on st.stack_id = s.id
    cross join q
   where s.deletion_scheduled_for is null
     and (q.t = '' or s.name ilike '%' || q.t || '%' or s.slug ilike '%' || q.t || '%' or coalesce(s.description, '') ilike '%' || q.t || '%')
   order by
     case when p_sort = 'popular' then coalesce(st.member_count, 0) end desc nulls last,
     case when p_sort = 'active' then st.last_post_at end desc nulls last,
     s.created_at desc, s.id
  offset least(greatest(coalesce(p_offset, 0), 0), 2000)
   limit least(greatest(coalesce(p_limit, 24), 1), 50);
$$;
revoke all on function public.explore_stacks(text, text, integer, integer) from public;
grant execute on function public.explore_stacks(text, text, integer, integer) to anon, authenticated;

-- 링크 미리보기: 배너가 바뀌어도 다시 만들도록
drop trigger stacks_preview_upd on public.stacks;
create trigger stacks_preview_upd after update on public.stacks
  for each row when (
    old.slug is distinct from new.slug or old.name is distinct from new.name or old.description is distinct from new.description
    or old.logo_path is distinct from new.logo_path or old.banner_path is distinct from new.banner_path
    or old.deletion_scheduled_for is distinct from new.deletion_scheduled_for
  ) execute function private.bump_preview_version();
