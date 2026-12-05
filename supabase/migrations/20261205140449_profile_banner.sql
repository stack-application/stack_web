-- 프로필 배너 (가로로 긴 사진, GIF 도): 설정 > 프로필에서 올림 → 프로필 화면 위
-- · profiles.banner_path, 파일은 profile-banners 버킷 "<uid>/<uuid>.webp|jpg|png|gif" (8MB, GIF 는 자르지 않고 그대로)
-- · 바꾸거나 지우면 예전 파일, 탈퇴하면 폴더 전체를 삭제 목록으로

alter table public.profiles
  add column banner_path text check (banner_path is null or banner_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$');
grant select (banner_path) on public.profiles to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-banners', 'profile-banners', true, 8388608, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

create policy "프로필 배너: 내 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-banners' and public.is_account_active()
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$');
create policy "프로필 배너: 내 것 보기"
  on storage.objects for select to authenticated
  using (bucket_id = 'profile-banners' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "프로필 배너: 내 것 지우기"
  on storage.objects for delete to authenticated
  using (bucket_id = 'profile-banners' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.set_profile_banner(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me  uuid := (select auth.uid());
  v_old text;
begin
  if v_me is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select banner_path into v_old from public.profiles where id = v_me;
  if p_path is not null and p_path is distinct from v_old then
    if p_path !~ ('^' || v_me::text || '/[0-9a-f-]{36}\.(webp|jpg|png|gif)$')
       or not exists (select 1 from storage.objects where bucket_id = 'profile-banners' and name = p_path) then
      raise exception 'invalid_banner' using errcode = 'P0001';
    end if;
  end if;
  update public.profiles set banner_path = p_path where id = v_me;
  if v_old is not null and v_old is distinct from p_path then
    perform private.enqueue_storage_deletion('profile-banners', array[v_old]);
  end if;
end;
$$;
revoke all on function public.set_profile_banner(text) from public, anon;
grant execute on function public.set_profile_banner(text) to authenticated;

-- 탈퇴: 배너 폴더도
create or replace function private.delete_accounts(p_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return 0;
  end if;
  perform private.enqueue_storage_deletion('avatars', array(
    select o.name from storage.objects o
     where o.bucket_id = 'avatars'
       and (o.owner_id = any (select unnest(p_ids)::text)
            or (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text))
  ));
  perform private.enqueue_storage_deletion('stack-logos', array(
    select o.name from storage.objects o
     where o.bucket_id = 'stack-logos'
       and (o.owner_id = any (select unnest(p_ids)::text)
            or (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text))
       and not exists (
         select 1 from public.stacks s
          where s.logo_path = o.name and s.owner_id <> all (p_ids)
       )
  ));
  perform private.enqueue_storage_deletion('message-media', array(
    select o.name from storage.objects o
     where o.bucket_id = 'message-media' and (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text)
  ));
  perform private.enqueue_storage_deletion('profile-banners', array(
    select o.name from storage.objects o
     where o.bucket_id = 'profile-banners' and (storage.foldername(o.name))[1] = any (select unnest(p_ids)::text)
  ));
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  perform private.process_storage_deletions();
  return v_count;
end;
$function$;
