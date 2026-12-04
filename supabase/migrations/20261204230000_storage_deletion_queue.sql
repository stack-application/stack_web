-- ─────────────────────────────────────────────────────────────────────────────
-- 저장소 파일 완전 삭제
--
-- SQL 로 storage.objects 를 지우면 기록만 사라지고 실제 파일은 저장소에 남는다.
-- → 지울 파일을 대기 목록에 올리고, Supabase 저장소 API(DELETE)를 pg_net 으로 호출해
--   파일과 기록을 함께 지운다. 실패하면 다음 회차에 다시 시도.
--
-- 필요한 비밀 키: Vault 의 'stack_storage_secret_key' (대시보드에서 직접 등록 — 코드·채팅에 두지 않음)
--   select vault.create_secret('<secret key>', 'stack_storage_secret_key', 'Stack: 저장소 파일 삭제용');
-- 키가 없으면 요청을 보내지 않고 목록만 보관한다.
-- ─────────────────────────────────────────────────────────────────────────────

create extension if not exists pg_net;

-- 1) 설정 (공개 정보만)
create table if not exists private.config (
  key   text primary key,
  value text not null
);
alter table private.config enable row level security;
insert into private.config (key, value)
values ('project_url', 'https://lzhcosskrmbbjhahxguk.supabase.co')
on conflict (key) do update set value = excluded.value;

-- 2) 삭제 대기 목록
create table private.storage_deletion_queue (
  id              bigint generated always as identity primary key,
  bucket_id       text not null,
  name            text not null,
  attempts        integer not null default 0,
  last_request_id bigint,
  last_attempt_at timestamptz,
  created_at      timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table private.storage_deletion_queue enable row level security;

-- 3) 목록에 올리기 (저장소 이름 규칙에 맞는 것만)
create or replace function private.enqueue_storage_deletion(p_bucket text, p_names text[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.storage_deletion_queue (bucket_id, name)
  select p_bucket, n
    from unnest(coalesce(p_names, '{}')) as n
   where n ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
  on conflict (bucket_id, name) do nothing;
$$;

-- 4) 처리: 이미 사라진 항목 정리 → 남은 항목에 DELETE 요청 (5분 간격, 최대 50회)
create or replace function private.process_storage_deletions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key     text;
  v_url     text;
  v_headers jsonb;
  v_sent    integer := 0;
  r         record;
begin
  -- 저장소에서 이미 지워진 항목은 목록에서 뺀다
  delete from private.storage_deletion_queue q
   where not exists (select 1 from storage.objects o where o.bucket_id = q.bucket_id and o.name = q.name);

  select decrypted_secret into v_key
    from vault.decrypted_secrets
   where name = 'stack_storage_secret_key'
   limit 1;
  if v_key is null then
    return 0; -- 키가 등록되기 전: 목록만 보관
  end if;

  select value into v_url from private.config where key = 'project_url';
  v_headers := jsonb_build_object('apikey', v_key)
    || case when v_key like 'eyJ%' then jsonb_build_object('Authorization', 'Bearer ' || v_key) else '{}'::jsonb end;

  for r in
    select id, bucket_id, name
      from private.storage_deletion_queue
     where attempts < 50
       and (last_attempt_at is null or last_attempt_at < now() - interval '5 minutes')
     order by id
     limit 200
  loop
    update private.storage_deletion_queue
       set attempts = attempts + 1,
           last_attempt_at = now(),
           last_request_id = net.http_delete(
             url := v_url || '/storage/v1/object/' || r.bucket_id || '/' || r.name,
             headers := v_headers,
             timeout_milliseconds := 10000
           )
     where id = r.id;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

-- 5) 계정 삭제: 사진은 기록을 직접 지우지 않고 목록에 올린 뒤 바로 삭제 요청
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
  delete from auth.users where id = any (p_ids);
  get diagnostics v_count = row_count;
  perform private.process_storage_deletions();
  return v_count;
end;
$$;

-- 6) 프로필 사진 교체: 이전 사진을 서버가 목록에 올림 (앱의 삭제가 실패해도 결국 지워짐)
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
  if v_old is not null and v_old is distinct from p_path then
    perform private.enqueue_storage_deletion('avatars', array[v_old]);
    return v_old;
  end if;
  return null;
end;
$$;

-- 7) 10분마다 처리
select cron.schedule(
  'stack-process-storage-deletions',
  '*/10 * * * *',
  $$select private.process_storage_deletions()$$
);
