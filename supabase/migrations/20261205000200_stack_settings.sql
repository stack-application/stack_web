-- ─────────────────────────────────────────────────────────────────────────────
-- Stack 설정: 기본 정보 수정(운영진) · 삭제(만든 사람)
-- + 계정 삭제 시, 다른 Stack 이 아직 쓰고 있는 로고 파일은 지우지 않음
-- ─────────────────────────────────────────────────────────────────────────────

-- 내 역할 (없으면 null)
create or replace function private.stack_role(p_stack_id uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.stack_members where stack_id = p_stack_id and user_id = p_user;
$$;

-- 기본 정보 수정: 이름 · 로고(사진 경로 또는 null=첫 글자) · 색. 바뀐 이전 로고는 삭제 목록에
create or replace function public.update_stack(p_slug text, p_name text, p_logo_path text, p_logo_color text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_stack public.stacks;
  v_name  text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_color text := upper(coalesce(p_logo_color, ''));
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  select * into v_stack from public.stacks where slug = lower(p_slug);
  if v_stack.id is null then
    raise exception 'stack_not_found' using errcode = 'P0002';
  end if;
  if coalesce(private.stack_role(v_stack.id, v_uid), '') not in ('owner', 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_color !~ '^#[0-9A-F]{6}$' then
    raise exception 'invalid_color' using errcode = 'P0001';
  end if;
  -- 새 사진은 본인이 올린 파일만 (그대로 두는 경우는 통과)
  if p_logo_path is not null and p_logo_path is distinct from v_stack.logo_path then
    if p_logo_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(webp|jpg)$')
       or not exists (select 1 from storage.objects
                       where bucket_id = 'stack-logos' and name = p_logo_path and owner_id = v_uid::text) then
      raise exception 'invalid_logo' using errcode = 'P0001';
    end if;
  end if;

  update public.stacks
     set name = v_name, logo_path = p_logo_path, logo_color = v_color
   where id = v_stack.id;

  if v_stack.logo_path is not null and v_stack.logo_path is distinct from p_logo_path then
    perform private.enqueue_storage_deletion('stack-logos', array[v_stack.logo_path]);
  end if;
end;
$$;

-- 삭제: 만든 사람만, 주소를 다시 입력해 확인
create or replace function public.delete_stack(p_slug text, p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_stack public.stacks;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_stack from public.stacks where slug = lower(p_slug);
  if v_stack.id is null then
    raise exception 'stack_not_found' using errcode = 'P0002';
  end if;
  if v_stack.owner_id <> v_uid then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if lower(btrim(coalesce(p_confirm, ''))) <> v_stack.slug then
    raise exception 'confirm_mismatch' using errcode = 'P0001';
  end if;
  if v_stack.logo_path is not null then
    perform private.enqueue_storage_deletion('stack-logos', array[v_stack.logo_path]);
  end if;
  delete from public.stacks where id = v_stack.id;
  perform private.process_storage_deletions();
end;
$$;

revoke all on function public.update_stack(text, text, text, text) from public, anon;
revoke all on function public.delete_stack(text, text) from public, anon;
grant execute on function public.update_stack(text, text, text, text) to authenticated;
grant execute on function public.delete_stack(text, text) to authenticated;

-- 계정 삭제: 지워지는 사람들의 폴더 파일 중 "남는 Stack 이 로고로 쓰는 파일"은 남김
create or replace function private.delete_accounts(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  perform private.process_storage_deletions();
  return v_count;
end;
$$;
