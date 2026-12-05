-- ─────────────────────────────────────────────────────────────────────────────
-- 가입 신청 답 다듬기 고침: 단답은 줄바꿈까지 공백으로, 장문은 줄바꿈만 남기고 제어 문자를 공백으로
-- (앞 마이그레이션의 정규식이 Postgres 에서 의도대로 동작하지 않았음)
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.join_stack(p_stack uuid, p_answers jsonb default null, p_invite text default null)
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
          -- 단답: 줄바꿈도 공백으로 / 장문: 줄바꿈만 남기고 나머지 제어 문자는 공백으로
          v_text := replace(coalesce(v_val #>> '{}', ''), E'\r\n', E'\n');
          v_text := case q ->> 'type'
                      when 'short' then regexp_replace(v_text, '[[:cntrl:]]+', ' ', 'g')
                      else regexp_replace(v_text, '[\x01-\x09\x0b-\x1f\x7f]+', ' ', 'g')
                    end;
          v_text := nullif(btrim(v_text), '');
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
