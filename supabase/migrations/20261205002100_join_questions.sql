-- ─────────────────────────────────────────────────────────────────────────────
-- 가입 질문 확장: 질문 여러 개 (최대 10) · 형식
--   형식: short 단답(100자) · long 장문(1000자) · single 하나 고르기 · multi 여러 개 고르기 · agree 동의(체크)
--   질문: { id, type, title(1~100), description(~200), required, options(고르기: 2~10개, 각 1~50자) }
--   신청: 그때의 질문 · 답을 함께 저장 (나중에 질문을 바꿔도 받은 신청은 그대로) → answers [{ id, type, title, value }]
--   기존 질문 하나(join_question) · 답(answer)은 장문 · 필수 질문으로 옮기고 열은 지움
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stacks add column join_questions jsonb not null default '[]'::jsonb
  check (jsonb_typeof(join_questions) = 'array' and jsonb_array_length(join_questions) <= 10 and octet_length(join_questions::text) <= 16384);
grant select (join_questions) on public.stacks to anon, authenticated;

alter table public.stack_join_requests add column answers jsonb not null default '[]'::jsonb
  check (jsonb_typeof(answers) = 'array' and octet_length(answers::text) <= 32768);

-- 옮기기
update public.stacks
   set join_questions = jsonb_build_array(jsonb_build_object(
         'id', gen_random_uuid(), 'type', 'long', 'title', left(join_question, 100), 'description', '', 'required', true, 'options', '[]'::jsonb))
 where join_question is not null;
update public.stack_join_requests r
   set answers = jsonb_build_array(jsonb_build_object('id', null, 'type', 'long', 'title', coalesce(s.join_question, '가입 질문'), 'value', r.answer))
  from public.stacks s
 where s.id = r.stack_id and r.answer is not null;

-- 질문 목록 검사 · 다듬기 (잘못되면 오류)
create function private.clean_join_questions(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  q       jsonb;
  out     jsonb := '[]'::jsonb;
  v_type  text;
  v_title text;
  v_desc  text;
  v_opts  jsonb;
  v_opt   text;
  v_clean jsonb;
  v_ids   text[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 10 then
    raise exception 'invalid_question' using errcode = 'P0001';
  end if;
  for q in select value from jsonb_array_elements(p) loop
    v_type := q ->> 'type';
    v_title := btrim(regexp_replace(coalesce(q ->> 'title', ''), '\s+', ' ', 'g'));
    v_desc := btrim(coalesce(q ->> 'description', ''));
    if jsonb_typeof(q) <> 'object'
       or coalesce(q ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (q ->> 'id') = any (v_ids)
       or v_type is null or v_type not in ('short', 'long', 'single', 'multi', 'agree')
       or char_length(v_title) not between 1 and 100 or v_title ~ '[[:cntrl:]]'
       or char_length(v_desc) > 200 or v_desc ~ '[[:cntrl:]]'
       or jsonb_typeof(q -> 'required') is distinct from 'boolean' then
      raise exception 'invalid_question' using errcode = 'P0001';
    end if;
    v_ids := v_ids || (q ->> 'id');
    v_clean := '[]'::jsonb;
    if v_type in ('single', 'multi') then
      v_opts := q -> 'options';
      if jsonb_typeof(v_opts) is distinct from 'array' or jsonb_array_length(v_opts) not between 2 and 10 then
        raise exception 'invalid_question' using errcode = 'P0001';
      end if;
      for v_opt in select btrim(x) from jsonb_array_elements_text(v_opts) x loop
        if char_length(v_opt) not between 1 and 50 or v_opt ~ '[[:cntrl:]]' or v_clean ? v_opt then
          raise exception 'invalid_question' using errcode = 'P0001';
        end if;
        v_clean := v_clean || to_jsonb(v_opt);
      end loop;
    end if;
    out := out || jsonb_build_object('id', q ->> 'id', 'type', v_type, 'title', v_title, 'description', v_desc,
                                     'required', (q ->> 'required')::boolean, 'options', v_clean);
  end loop;
  return out;
end;
$$;

-- 참여 설정 저장 (가입 방식 · 질문)
drop function public.update_join_settings(uuid, text, text);
create function public.update_join_settings(p_stack uuid, p_mode text, p_questions jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_account_active() or not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if p_mode not in ('open', 'approval', 'invite', 'closed') then
    raise exception 'invalid_mode' using errcode = 'P0001';
  end if;
  update public.stacks set join_mode = p_mode, join_questions = private.clean_join_questions(coalesce(p_questions, '[]'::jsonb)) where id = p_stack;
end;
$$;

-- 가입 · 가입 신청 (답: { 질문 id: 값 } — 단답 · 장문 문자열, 하나 고르기 문자열, 여러 개 고르기 문자열 배열, 동의 true/false)
drop function public.join_stack(uuid, text, text);
create function public.join_stack(p_stack uuid, p_answers jsonb default null, p_invite text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_stack   public.stacks;
  v_code    text;
  q         jsonb;
  v_val     jsonb;
  v_text    text;
  v_out     jsonb := '[]'::jsonb;
  v_answers jsonb := coalesce(p_answers, '{}'::jsonb);
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_inactive' using errcode = 'P0001';
  end if;
  select * into v_stack from public.stacks where id = p_stack;
  if v_stack.id is null then
    raise exception 'stack_not_found' using errcode = 'P0002';
  end if;
  if v_stack.deletion_scheduled_for is not null then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stack_members where stack_id = p_stack and user_id = v_uid) then
    return 'member';
  end if;
  if exists (select 1 from public.stack_bans where stack_id = p_stack and user_id = v_uid) then
    raise exception 'banned' using errcode = 'P0001';
  end if;
  if v_stack.join_mode = 'closed' then
    raise exception 'join_closed' using errcode = 'P0001';
  end if;
  if (select count(*) from public.stack_members where user_id = v_uid) >= 500 then
    raise exception 'join_limit' using errcode = 'P0001';
  end if;

  -- 초대 링크: 승인 없이 바로
  if p_invite is not null then
    update public.stack_invites
       set uses = uses + 1
     where code = p_invite and stack_id = p_stack and not revoked
       and (expires_at is null or expires_at > now())
       and (max_uses is null or uses < max_uses)
    returning code into v_code;
    if v_code is null then
      raise exception 'invite_invalid' using errcode = 'P0001';
    end if;
    insert into public.stack_members (stack_id, user_id, role) values (p_stack, v_uid, 'member');
    delete from public.stack_join_requests where stack_id = p_stack and user_id = v_uid;
    return 'joined';
  end if;

  if v_stack.join_mode = 'invite' then
    raise exception 'invite_only' using errcode = 'P0001';
  end if;

  if v_stack.join_mode = 'approval' then
    if jsonb_typeof(v_answers) <> 'object' then
      raise exception 'invalid_answer' using errcode = 'P0001';
    end if;
    -- 질문마다 답 검사 → 그때의 질문과 함께 저장
    for q in select value from jsonb_array_elements(v_stack.join_questions) loop
      v_val := v_answers -> (q ->> 'id');
      case q ->> 'type'
        when 'short', 'long' then
          if v_val is not null and jsonb_typeof(v_val) not in ('string', 'null') then
            raise exception 'invalid_answer' using errcode = 'P0001';
          end if;
          v_text := nullif(btrim(regexp_replace(coalesce(v_val #>> '{}', ''), '[[:cntrl:]&&[^\n]]+', ' ', 'g')), '');
          if v_text is not null and char_length(v_text) > (case q ->> 'type' when 'short' then 100 else 1000 end) then
            raise exception 'invalid_answer' using errcode = 'P0001';
          end if;
          v_val := to_jsonb(v_text);
          if v_text is null then v_val := 'null'::jsonb; end if;
        when 'single' then
          if v_val is not null and jsonb_typeof(v_val) <> 'null'
             and (jsonb_typeof(v_val) <> 'string' or not (q -> 'options') ? (v_val #>> '{}')) then
            raise exception 'invalid_answer' using errcode = 'P0001';
          end if;
          v_val := coalesce(v_val, 'null'::jsonb);
        when 'multi' then
          if v_val is null or jsonb_typeof(v_val) = 'null' then
            v_val := '[]'::jsonb;
          elsif jsonb_typeof(v_val) <> 'array'
             or exists (select 1 from jsonb_array_elements(v_val) x where jsonb_typeof(x) <> 'string' or not (q -> 'options') ? (x #>> '{}'))
             or (select count(distinct x) from jsonb_array_elements_text(v_val) x) <> jsonb_array_length(v_val) then
            raise exception 'invalid_answer' using errcode = 'P0001';
          end if;
        when 'agree' then
          if v_val is not null and jsonb_typeof(v_val) not in ('boolean', 'null') then
            raise exception 'invalid_answer' using errcode = 'P0001';
          end if;
          v_val := to_jsonb(coalesce((v_val #>> '{}')::boolean, false));
        else
          v_val := 'null'::jsonb;
      end case;
      -- 필수: 비어 있으면 안 됨 (동의는 체크해야 함)
      if (q ->> 'required')::boolean and (
           jsonb_typeof(v_val) = 'null'
           or (jsonb_typeof(v_val) = 'array' and jsonb_array_length(v_val) = 0)
           or v_val = 'false'::jsonb) then
        raise exception 'answer_required' using errcode = 'P0001';
      end if;
      v_out := v_out || jsonb_build_object('id', q ->> 'id', 'type', q ->> 'type', 'title', q ->> 'title', 'value', v_val);
    end loop;

    insert into public.stack_join_requests (stack_id, user_id, answers) values (p_stack, v_uid, v_out)
    on conflict (stack_id, user_id) do update set answers = excluded.answers, created_at = now();
    return 'requested';
  end if;

  insert into public.stack_members (stack_id, user_id, role) values (p_stack, v_uid, 'member');
  return 'joined';
end;
$$;

-- 신청 목록: 답(그때의 질문 포함)
create or replace function public.list_join_requests(p_stack uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_stack_permission(p_stack, 'manage_joins') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', r.user_id, 'answers', r.answers, 'created_at', r.created_at,
             'handle', p.handle, 'display_name', p.display_name, 'avatar_path', p.avatar_path, 'avatar_url', p.avatar_url)
           order by r.created_at)
      from public.stack_join_requests r
      join public.profiles p on p.id = r.user_id
     where r.stack_id = p_stack), '[]'::jsonb);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.join_stack(uuid, jsonb, text)', 'public.update_join_settings(uuid, text, jsonb)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function private.clean_join_questions(jsonb) from public, anon, authenticated;

-- 예전 열 지우기 (옮긴 뒤)
alter table public.stacks drop column join_question;
alter table public.stack_join_requests drop column answer;
