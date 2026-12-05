-- 운영 기록: Stack 에서 운영진이 한 일 (누가 · 언제 · 무엇을)
-- · 표가 바뀔 때 트리거가 남김 (함수마다 넣지 않아도 새 운영 기능이 빠지지 않게). 로그인한 사람이 한 것만 (자동 정리 등은 뺌)
-- · 자기 글 · 댓글 · 스스로 나가기처럼 본인 일은 남기지 않음
-- · 보기: 그 Stack 의 운영 권한이 하나라도 있는 사람 · 사이트 운영자 (Stack 설정 > 운영 기록). 1년 지나면 지움
-- · 내보내기 · 차단 · 가입 거절은 한 번에 일어나는 일이 여럿이라, 끝난 뒤(커밋 때) 무엇이었는지 보고 하나만 남김

create table public.stack_audit_log (
  id          bigint generated always as identity primary key,
  stack_id    uuid not null references public.stacks (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null check (char_length(action) <= 40),
  target_user uuid references public.profiles (id) on delete set null,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index stack_audit_log_recent on public.stack_audit_log (stack_id, created_at desc);
create index stack_audit_log_actor on public.stack_audit_log (actor_id);
create index stack_audit_log_target on public.stack_audit_log (target_user);

create function public.can_view_stack_audit(p_stack uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (public.is_site_admin() or cardinality(coalesce(private.stack_permissions_of(p_stack, (select auth.uid())), array[]::text[])) > 0);
$$;
revoke all on function public.can_view_stack_audit(uuid) from public, anon;
grant execute on function public.can_view_stack_audit(uuid) to authenticated;

grant select on public.stack_audit_log to authenticated;
create policy "운영 기록: 운영진 · 사이트 운영자만" on public.stack_audit_log for select to authenticated
  using (public.can_view_stack_audit(stack_id));

-- 남기기 (로그인한 사람이 한 것만, Stack 이 남아 있을 때만)
create function private.audit(p_stack uuid, p_action text, p_target uuid, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or p_stack is null or not exists (select 1 from public.stacks where id = p_stack) then
    return;
  end if;
  insert into public.stack_audit_log (stack_id, actor_id, action, target_user, detail)
  values (p_stack, v_actor, p_action, p_target, coalesce(p_detail, '{}'::jsonb));
end;
$$;
revoke all on function private.audit(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- ── Stack 정보 ──
create function private.audit_stacks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields text[] := array[]::text[];
begin
  if new.deletion_scheduled_for is distinct from old.deletion_scheduled_for then
    perform private.audit(new.id, case when new.deletion_scheduled_for is null then 'stack.delete_canceled' else 'stack.delete_requested' end, null);
  end if;
  if new.name is distinct from old.name then v_fields := v_fields || 'name'; end if;
  if new.slug is distinct from old.slug then v_fields := v_fields || 'slug'; end if;
  if new.description is distinct from old.description then v_fields := v_fields || 'description'; end if;
  if new.logo_path is distinct from old.logo_path or new.logo_color is distinct from old.logo_color then v_fields := v_fields || 'logo'; end if;
  if new.banner_path is distinct from old.banner_path then v_fields := v_fields || 'banner'; end if;
  if new.join_mode is distinct from old.join_mode or new.join_questions is distinct from old.join_questions then v_fields := v_fields || 'join'; end if;
  if new.owner_id is distinct from old.owner_id then v_fields := v_fields || 'owner'; end if;
  if cardinality(v_fields) > 0 then
    perform private.audit(new.id, 'stack.update', null, jsonb_build_object('fields', to_jsonb(v_fields), 'name', new.name));
  end if;
  return null;
end;
$$;
create trigger stacks_audit after update on public.stacks for each row execute function private.audit_stacks();

-- ── 멤버: 역할 바꾸기 · 가입 승인(들인 것) ──
create function private.audit_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- 남이 들인 것 = 가입 승인 (스스로 가입 · 초대로 들어온 것은 빼고)
    if new.user_id is distinct from (select auth.uid()) then
      perform private.audit(new.stack_id, 'join.approve', new.user_id);
    end if;
  elsif new.role is distinct from old.role then
    perform private.audit(new.stack_id, 'member.role', new.user_id, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return null;
end;
$$;
create trigger stack_members_audit after insert or update on public.stack_members for each row execute function private.audit_members();

-- 내보내기: 끝난 뒤 보고 (같이 차단했으면 차단만 남김)
create function private.audit_member_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.user_id is distinct from (select auth.uid())
     and not exists (select 1 from public.stack_bans where stack_id = old.stack_id and user_id = old.user_id and created_at >= now()) then
    perform private.audit(old.stack_id, 'member.kick', old.user_id);
  end if;
  return null;
end;
$$;
create constraint trigger stack_members_removed_audit after delete on public.stack_members
  deferrable initially deferred for each row execute function private.audit_member_removed();

-- 가입 신청을 남이 지움: 끝난 뒤 멤버가 됐으면 승인(멤버 쪽에서 남김), 차단했으면 차단, 아니면 거절
create function private.audit_join_request_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.user_id is distinct from (select auth.uid())
     and not exists (select 1 from public.stack_members where stack_id = old.stack_id and user_id = old.user_id)
     and not exists (select 1 from public.stack_bans where stack_id = old.stack_id and user_id = old.user_id and created_at >= now()) then
    perform private.audit(old.stack_id, 'join.reject', old.user_id);
  end if;
  return null;
end;
$$;
create constraint trigger stack_join_requests_removed_audit after delete on public.stack_join_requests
  deferrable initially deferred for each row execute function private.audit_join_request_removed();

-- 차단 · 풀기
create function private.audit_bans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.audit(old.stack_id, 'member.unban', old.user_id);
  else
    perform private.audit(new.stack_id, 'member.ban', new.user_id, jsonb_build_object('reason', left(coalesce(new.reason, ''), 200)));
  end if;
  return null;
end;
$$;
create trigger stack_bans_audit after insert or update or delete on public.stack_bans for each row execute function private.audit_bans();

-- 멤버 클래스 주기 · 빼기 (자기 것은 빼고)
create function private.audit_member_classes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.stack_member_classes := case when tg_op = 'DELETE' then old else new end;
begin
  if r.user_id is not distinct from (select auth.uid()) then
    return null;
  end if;
  perform private.audit(r.stack_id, case when tg_op = 'DELETE' then 'member.class_remove' else 'member.class_add' end, r.user_id,
                        jsonb_build_object('class', (select name from public.stack_classes where id = r.class_id)));
  return null;
end;
$$;
create trigger stack_member_classes_audit after insert or delete on public.stack_member_classes for each row execute function private.audit_member_classes();

-- ── 클래스 · 게시판 (순서만 바뀐 것은 빼고) ──
create function private.audit_classes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit(new.stack_id, 'class.create', null, jsonb_build_object('name', new.name));
  elsif tg_op = 'DELETE' then
    perform private.audit(old.stack_id, 'class.delete', null, jsonb_build_object('name', old.name));
  elsif (to_jsonb(new) - 'position') is distinct from (to_jsonb(old) - 'position') then
    perform private.audit(new.stack_id, 'class.update', null, jsonb_build_object('name', new.name, 'old_name', old.name));
  end if;
  return null;
end;
$$;
create trigger stack_classes_audit after insert or update or delete on public.stack_classes for each row execute function private.audit_classes();

create function private.audit_boards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit(new.stack_id, 'board.create', null, jsonb_build_object('name', new.name));
  elsif tg_op = 'DELETE' then
    perform private.audit(old.stack_id, 'board.delete', null, jsonb_build_object('name', old.name));
  elsif (to_jsonb(new) - 'position' - 'group_id') is distinct from (to_jsonb(old) - 'position' - 'group_id') then
    perform private.audit(new.stack_id, 'board.update', null, jsonb_build_object('name', new.name, 'old_name', old.name));
  end if;
  return null;
end;
$$;
create trigger stack_boards_audit after insert or update or delete on public.stack_boards for each row execute function private.audit_boards();

-- ── 글 · 댓글: 가리기 · 되돌리기 · 공지 · 남의 것 지우기 ──
create function private.audit_posts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.author_id is distinct from (select auth.uid()) then
      perform private.audit(old.stack_id, 'post.delete', old.author_id, jsonb_build_object('title', left(old.title, 120)));
    end if;
    return null;
  end if;
  if new.hidden_at is distinct from old.hidden_at then
    perform private.audit(new.stack_id, case when new.hidden_at is null then 'post.unhide' else 'post.hide' end, new.author_id,
                          jsonb_build_object('title', left(new.title, 120), 'post_id', new.id));
  end if;
  if new.notice is distinct from old.notice then
    perform private.audit(new.stack_id, case when new.notice then 'post.pin' else 'post.unpin' end, new.author_id,
                          jsonb_build_object('title', left(new.title, 120), 'post_id', new.id));
  end if;
  return null;
end;
$$;
create trigger stack_posts_audit after update of hidden_at, notice or delete on public.stack_posts for each row execute function private.audit_posts();

create function private.audit_comments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.author_id is distinct from (select auth.uid()) and not old.deleted then
      perform private.audit(old.stack_id, 'comment.delete', old.author_id, jsonb_build_object('excerpt', left(old.excerpt, 120), 'post_id', old.post_id));
    end if;
    return null;
  end if;
  if new.hidden is distinct from old.hidden then
    perform private.audit(new.stack_id, case when new.hidden then 'comment.hide' else 'comment.unhide' end, new.author_id,
                          jsonb_build_object('excerpt', left(coalesce(nullif(old.excerpt, ''), new.excerpt), 120), 'post_id', new.post_id));
  elsif new.deleted and not old.deleted and old.author_id is distinct from (select auth.uid()) then
    perform private.audit(new.stack_id, 'comment.delete', old.author_id, jsonb_build_object('excerpt', left(old.excerpt, 120), 'post_id', new.post_id));
  end if;
  return null;
end;
$$;
create trigger stack_comments_audit after update of hidden, deleted or delete on public.stack_comments for each row execute function private.audit_comments();

-- ── 홈 · 초대 ──
create function private.audit_homes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.audit(new.stack_id, 'home.update', null);
  return null;
end;
$$;
create trigger stack_homes_audit after insert or update of content on public.stack_homes for each row execute function private.audit_homes();

create function private.audit_invites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit(new.stack_id, 'invite.create', null, jsonb_build_object('max_uses', new.max_uses, 'expires_at', new.expires_at));
  elsif new.revoked and not old.revoked then
    perform private.audit(new.stack_id, 'invite.revoke', null);
  end if;
  return null;
end;
$$;
create trigger stack_invites_audit after insert or update of revoked on public.stack_invites for each row execute function private.audit_invites();

revoke all on function private.audit_stacks(), private.audit_members(), private.audit_member_removed(), private.audit_join_request_removed(),
  private.audit_bans(), private.audit_member_classes(), private.audit_classes(), private.audit_boards(), private.audit_posts(),
  private.audit_comments(), private.audit_homes(), private.audit_invites() from public, anon, authenticated;

-- 1년 지난 기록은 지움 (매일)
select cron.schedule('stack-audit-log-prune', '47 4 * * *', $$delete from public.stack_audit_log where created_at < now() - interval '1 year'$$);
