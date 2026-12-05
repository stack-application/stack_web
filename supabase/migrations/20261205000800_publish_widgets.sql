-- ─────────────────────────────────────────────────────────────────────────────
-- 위젯 편집을 "한꺼번에 반영"
--   · 편집 모드의 변경은 화면(초안)에만 있다가, 저장하면 이 함수 하나로 전부 반영 (한 트랜잭션 → 보는 사람은 한 번에 바뀜)
--   · 목록에 없는 위젯은 지우고, 있는 건 순서대로 넣거나 바꿈 (바뀐 게 없는 위젯은 건드리지 않음)
--   · 호출한 사람 권한으로 실행 → 기존 정책 · 검사(설정 · 사진 · 개수)가 그대로 적용
--   · 초안에서 올렸다가 저장하지 않은 사진은 하루 뒤 정리
-- ─────────────────────────────────────────────────────────────────────────────

create function public.publish_stack_widgets(p_stack uuid, p_widgets jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_row jsonb;
  v_i   integer := 0;
begin
  if not public.can_edit_stack(p_stack) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_widgets) is distinct from 'array' or jsonb_array_length(p_widgets) > 100 then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'list';
  end if;

  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into v_ids from jsonb_array_elements(p_widgets) e;
  if cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x) then
    raise exception 'invalid_widget' using errcode = 'P0001', detail = 'duplicate id';
  end if;

  delete from public.stack_widgets where stack_id = p_stack and id <> all (v_ids);

  for v_row in select value from jsonb_array_elements(p_widgets) loop
    v_i := v_i + 1;
    insert into public.stack_widgets as w (id, stack_id, type, sort, span_d, span_t, span_p, hide_d, hide_t, hide_p, config)
    values (
      (v_row ->> 'id')::uuid,
      p_stack,
      v_row ->> 'type',
      v_i,
      (v_row ->> 'span_d')::smallint,
      (v_row ->> 'span_t')::smallint,
      (v_row ->> 'span_p')::smallint,
      (v_row ->> 'hide_d')::boolean,
      (v_row ->> 'hide_t')::boolean,
      (v_row ->> 'hide_p')::boolean,
      coalesce(v_row -> 'config', '{}'::jsonb)
    )
    on conflict (id) do update
       set sort = excluded.sort,
           span_d = excluded.span_d,
           span_t = excluded.span_t,
           span_p = excluded.span_p,
           hide_d = excluded.hide_d,
           hide_t = excluded.hide_t,
           hide_p = excluded.hide_p,
           config = excluded.config
     where w.stack_id = p_stack
       and (w.sort, w.span_d, w.span_t, w.span_p, w.hide_d, w.hide_t, w.hide_p, w.config)
           is distinct from
           (excluded.sort, excluded.span_d, excluded.span_t, excluded.span_p, excluded.hide_d, excluded.hide_t, excluded.hide_p, excluded.config);
  end loop;
end;
$$;

revoke all on function public.publish_stack_widgets(uuid, jsonb) from public, anon;
grant execute on function public.publish_stack_widgets(uuid, jsonb) to authenticated;

-- 사진 경로로 찾기 (정리 · 공유 여부 확인)
create index stack_widgets_src on public.stack_widgets ((config ->> 'src')) where config ? 'src';

-- 어떤 위젯도 안 쓰는 지 하루 넘은 사진 → 삭제 목록 (초안에서 올리고 저장 안 한 것 등)
create function private.cleanup_unused_media()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.enqueue_storage_deletion('stack-media', array(
    select o.name from storage.objects o
     where o.bucket_id = 'stack-media'
       and o.created_at < now() - interval '1 day'
       and not exists (select 1 from public.stack_widgets w where w.config ->> 'src' = o.name)
     limit 500
  ));
end;
$$;

select cron.schedule('stack-cleanup-unused-media', '17 * * * *', $$select private.cleanup_unused_media()$$);
