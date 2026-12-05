-- 링크 미리보기: 내용이 바뀔 때만 다시 배포
--
-- 미리보기 페이지(Stack · 글마다)는 배포할 때 만들어진다 (scripts/prerender-meta.mjs).
-- 미리보기에 보이는 값이 바뀌면 버전을 올리고, 1분마다 버전이 배포된 것보다 높으면 GitHub 에 배포를 요청한다.
-- · 짧은 시간에 여러 번 바뀌어도 1분 단위로 모아서 한 번
-- · 배포 요청 사이는 최소 5분 (배포가 너무 잦지 않게. 그 사이 바뀐 것은 다음 요청에)
-- · 토큰(Vault 'stack_github_dispatch_token')이 없으면 요청하지 않고 기다림 → npm run preview:setup

create table private.preview_state (
  id            boolean primary key default true check (id),
  version       bigint not null default 0,
  sent_version  bigint not null default 0,
  changed_at    timestamptz,
  sent_at       timestamptz
);
alter table private.preview_state enable row level security;
insert into private.preview_state default values;

insert into private.config (key, value) values ('github_repo', 'stack-application/stack_web')
on conflict (key) do nothing;

create function private.bump_preview_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.preview_state set version = version + 1, changed_at = now();
  return null;
end;
$$;
revoke all on function private.bump_preview_version() from public, anon, authenticated;

-- Stack: 새로 생김 · 지움 · 주소 · 이름 · 소개 · 로고 · 삭제 예정
create trigger stacks_preview_ins_del after insert or delete on public.stacks
  for each statement execute function private.bump_preview_version();
create trigger stacks_preview_upd after update on public.stacks
  for each row when (
    old.slug is distinct from new.slug or old.name is distinct from new.name or old.description is distinct from new.description
    or old.logo_path is distinct from new.logo_path or old.deletion_scheduled_for is distinct from new.deletion_scheduled_for
  ) execute function private.bump_preview_version();

-- 글: 새로 씀 · 지움 · 제목 · 본문 앞부분 · 대표 사진 · 가림 · 게시판 옮김
create trigger stack_posts_preview_ins_del after insert or delete on public.stack_posts
  for each statement execute function private.bump_preview_version();
create trigger stack_posts_preview_upd after update on public.stack_posts
  for each row when (
    old.title is distinct from new.title or old.excerpt is distinct from new.excerpt or old.thumb_path is distinct from new.thumb_path
    or old.hidden_at is distinct from new.hidden_at or old.board_id is distinct from new.board_id
  ) execute function private.bump_preview_version();

-- 게시판: 이름(글 미리보기에 보임) · 읽기 권한(공개 여부)
create trigger stack_boards_preview_ins_del after insert or delete on public.stack_boards
  for each statement execute function private.bump_preview_version();
create trigger stack_boards_preview_upd after update on public.stack_boards
  for each row when (old.name is distinct from new.name or old.read_access is distinct from new.read_access)
  execute function private.bump_preview_version();

-- 멤버 수 (Stack 미리보기에 보임)
create trigger stack_stats_preview_upd after update on public.stack_stats
  for each row when (old.member_count is distinct from new.member_count)
  execute function private.bump_preview_version();

-- 1분마다: 바뀐 게 있고 마지막 요청에서 5분이 지났으면 배포 요청
create function private.dispatch_preview_deploy()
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
  select * into s from private.preview_state for update skip locked;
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
  update private.preview_state set sent_version = s.version, sent_at = now();
end;
$$;
revoke all on function private.dispatch_preview_deploy() from public, anon, authenticated;

select cron.schedule('stack-preview-deploy', '* * * * *', $$select private.dispatch_preview_deploy()$$);
