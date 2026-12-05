-- 투표 마감 시간: poll 블록 attrs.endsAt (ISO 시각, 없으면 직접 마감할 때까지). 그 시각이 지나면 투표 불가

create or replace function public.vote_poll(p_post uuid, p_poll text, p_options text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_p    public.stack_posts;
  v_poll jsonb;
  v_ids  text[];
  v_pick text[] := array(select distinct x from unnest(coalesce(p_options, array[]::text[])) x);
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_p from public.stack_posts where id = p_post;
  if v_p.id is null or v_p.hidden_at is not null or not public.can_read_board(v_p.board_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.stacks where id = v_p.stack_id and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.stack_members where stack_id = v_p.stack_id and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if p_poll is null or p_poll !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'poll_not_found' using errcode = 'P0002';
  end if;
  v_poll := jsonb_path_query_first(v_p.content, 'strict $.** ? (@.type == "poll" && @.attrs.id == $id)', jsonb_build_object('id', p_poll));
  if v_poll is null then
    raise exception 'poll_not_found' using errcode = 'P0002';
  end if;
  if coalesce((v_poll #>> '{attrs,closed}')::boolean, false) then
    raise exception 'poll_closed' using errcode = 'P0001';
  end if;
  -- 마감 시간이 지났으면 (알맞은 시각 글자일 때만 읽음)
  if (v_poll #>> '{attrs,endsAt}') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$'
     and (v_poll #>> '{attrs,endsAt}')::timestamptz <= now() then
    raise exception 'poll_closed' using errcode = 'P0001';
  end if;
  select array_agg(o ->> 'id') into v_ids
    from jsonb_array_elements(case when jsonb_typeof(v_poll #> '{attrs,options}') = 'array' then v_poll #> '{attrs,options}' else '[]'::jsonb end) o;
  if not (v_pick <@ coalesce(v_ids, array[]::text[]))
     or (cardinality(v_pick) > 1 and not coalesce((v_poll #>> '{attrs,multiple}')::boolean, false)) then
    raise exception 'invalid_vote' using errcode = 'P0001';
  end if;

  delete from public.stack_poll_votes where post_id = p_post and poll_id = p_poll and user_id = v_uid;
  insert into public.stack_poll_votes (post_id, poll_id, user_id, option_id)
  select p_post, p_poll, v_uid, x from unnest(v_pick) x;
  perform private.recount_poll(p_post, p_poll);
end;
$$;
