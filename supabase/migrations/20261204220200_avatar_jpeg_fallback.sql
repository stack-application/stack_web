-- 프로필 사진: webp 를 만들 수 없는 브라우저(일부 Safari)를 위해 jpg 도 허용

update storage.buckets
   set allowed_mime_types = array['image/webp', 'image/jpeg']
 where id = 'avatars';

alter table public.profiles drop constraint profiles_avatar_path_check;
alter table public.profiles add constraint profiles_avatar_path_check
  check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$');

drop policy "프로필 사진: 본인 폴더에 올리기" on storage.objects;
create policy "프로필 사진: 본인 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_account_active()
  );

create or replace function public.set_my_avatar(p_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  if p_path is not null then
    if p_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(webp|jpg)$') then
      raise exception 'invalid_avatar' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from storage.objects
      where bucket_id = 'avatars' and name = p_path and owner_id = v_uid::text
    ) then
      raise exception 'invalid_avatar' using errcode = 'P0001';
    end if;
  end if;

  select avatar_path into v_old from public.profiles where id = v_uid;
  update public.profiles set avatar_path = p_path where id = v_uid;
  return case when v_old is distinct from p_path then v_old end;
end;
$$;
