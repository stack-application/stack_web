-- Stack 주소 변경 허용 (운영진). update_stack 에 새 주소 인자 추가
drop function if exists public.update_stack(text, text, text, text);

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

revoke all on function public.update_stack(text, text, text, text, text) from public, anon;
grant execute on function public.update_stack(text, text, text, text, text) to authenticated;
