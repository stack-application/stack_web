-- ─────────────────────────────────────────────────────────────────────────────
-- Stack 삭제 3일 유예 (계정 탈퇴와 같은 방식)
--   · delete_stack: 바로 지우지 않고 deletion_scheduled_for = 지금 + 3일
--   · cancel_stack_deletion: 만든 사람이 유예 중에 취소
--   · 유예 중에는 정보 수정 불가. 주소는 완전 삭제될 때까지 그대로 묶여 있음
--   · 기한이 지나면 pg_cron 이 10분마다 완전 삭제 (소속 cascade, 로고 파일은 삭제 목록으로)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stacks add column deletion_scheduled_for timestamptz;
grant select (deletion_scheduled_for) on public.stacks to anon, authenticated;

-- 삭제 요청 → 완전 삭제 예정 시각
drop function if exists public.delete_stack(text, text);
create function public.delete_stack(p_slug text, p_confirm text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_stack public.stacks;
  v_at    timestamptz;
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
  if v_stack.owner_id <> v_uid then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if lower(btrim(coalesce(p_confirm, ''))) <> v_stack.slug then
    raise exception 'confirm_mismatch' using errcode = 'P0001';
  end if;
  update public.stacks
     set deletion_scheduled_for = coalesce(deletion_scheduled_for, now() + interval '3 days')
   where id = v_stack.id
  returning deletion_scheduled_for into v_at;
  return v_at;
end;
$$;

-- 삭제 취소 (만든 사람)
create function public.cancel_stack_deletion(p_slug text)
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
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  select * into v_stack from public.stacks where slug = lower(p_slug);
  if v_stack.id is null then
    raise exception 'stack_not_found' using errcode = 'P0002';
  end if;
  if v_stack.owner_id <> v_uid then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_stack.deletion_scheduled_for is null then
    return;
  end if;
  if v_stack.deletion_scheduled_for <= now() then
    raise exception 'deletion_expired' using errcode = 'P0001';
  end if;
  update public.stacks set deletion_scheduled_for = null where id = v_stack.id;
end;
$$;

revoke all on function public.delete_stack(text, text) from public, anon;
revoke all on function public.cancel_stack_deletion(text) from public, anon;
grant execute on function public.delete_stack(text, text) to authenticated;
grant execute on function public.cancel_stack_deletion(text) to authenticated;

-- 정보 수정: 삭제 예정이면 막음 (나머지는 20261205000300 과 같음)
create or replace function public.update_stack(p_slug text, p_new_slug text, p_name text, p_logo_path text, p_logo_color text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_stack public.stacks;
  v_slug  text := lower(btrim(coalesce(p_new_slug, '')));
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
  if v_stack.deletion_scheduled_for is not null then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_color !~ '^#[0-9A-F]{6}$' then
    raise exception 'invalid_color' using errcode = 'P0001';
  end if;
  if v_slug <> v_stack.slug then
    if v_slug !~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$' or v_slug ~ '--' then
      raise exception 'invalid_slug' using errcode = 'P0001';
    end if;
    if private.is_reserved_stack_slug(v_slug) then
      raise exception 'slug_reserved' using errcode = 'P0001';
    end if;
  end if;
  if p_logo_path is not null and p_logo_path is distinct from v_stack.logo_path then
    if p_logo_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(webp|jpg)$')
       or not exists (select 1 from storage.objects
                       where bucket_id = 'stack-logos' and name = p_logo_path and owner_id = v_uid::text) then
      raise exception 'invalid_logo' using errcode = 'P0001';
    end if;
  end if;

  begin
    update public.stacks
       set slug = v_slug, name = v_name, logo_path = p_logo_path, logo_color = v_color
     where id = v_stack.id;
  exception when unique_violation then
    raise exception 'slug_taken' using errcode = 'P0001';
  end;

  if v_stack.logo_path is not null and v_stack.logo_path is distinct from p_logo_path then
    perform private.enqueue_storage_deletion('stack-logos', array[v_stack.logo_path]);
  end if;
  return v_slug;
end;
$$;

-- 기한 지난 Stack 완전 삭제
create function private.purge_deleted_stacks()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.enqueue_storage_deletion('stack-logos', array(
    select logo_path from public.stacks
     where deletion_scheduled_for <= now() and logo_path is not null
  ));
  delete from public.stacks where deletion_scheduled_for <= now();
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.process_storage_deletions();
  end if;
  return v_count;
end;
$$;

revoke all on function private.purge_deleted_stacks() from public, anon, authenticated;

select cron.schedule(
  'stack-purge-deleted-stacks',
  '*/10 * * * *',
  $$select private.purge_deleted_stacks()$$
);
