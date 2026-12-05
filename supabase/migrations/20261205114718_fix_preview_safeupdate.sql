-- 고침: 미리보기 버전 올리기가 앱의 쓰기를 막던 문제
-- 앱이 쓰는 연결(authenticator)에는 safeupdate 가 켜져 있어 WHERE 없는 UPDATE 를 거부한다 (오류 21000).
-- 트리거 안의 UPDATE 도 해당되어, Stack 만들기 · 글쓰기 · 가입 등이 실패했다. 한 줄짜리 표라도 WHERE 를 붙인다.

create or replace function private.bump_preview_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.preview_state set version = version + 1, changed_at = now() where id;
  return null;
end;
$$;
revoke all on function private.bump_preview_version() from public, anon, authenticated;

create or replace function private.dispatch_preview_deploy()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s       private.preview_state;
  v_token text;
  v_repo  text;
begin
  select * into s from private.preview_state where id for update skip locked;
  if not found or s.version <= s.sent_version then
    return;
  end if;
  if s.sent_at is not null and s.sent_at > now() - interval '5 minutes' then
    return;
  end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'stack_github_dispatch_token' limit 1;
  select value into v_repo from private.config where key = 'github_repo';
  if v_token is null or v_repo is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://api.github.com/repos/' || v_repo || '/dispatches',
    body := jsonb_build_object('event_type', 'previews'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'stack-preview',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  );
  update private.preview_state set sent_version = s.version, sent_at = now() where id;
end;
$$;
revoke all on function private.dispatch_preview_deploy() from public, anon, authenticated;
