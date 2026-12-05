-- 글 · 댓글 사진 · 파일 정리 (post-media · post-files)
-- 글 · 댓글을 지우거나, 고치며 사진을 뺐거나, Stack 이 지워졌거나, 올리고 쓰지 않은 것 → 저장소에 남던 것을 하루에 한 번 정리.
-- 어디서든(글 · 댓글 · 임시 저장 · 홈 · 가린 댓글 · 신고 내용 · 위젯) 주소가 하나라도 남아 있으면 지우지 않음
-- (글끼리 복사해 붙인 사진도 안전). 올린 지 하루가 안 된 것은 쓰는 중일 수 있어서 그대로.

-- 삭제 목록: 글 사진 · 파일은 "<stack>/<uid>/<uuid>.<확장자>" (세 단계) 도 받음
create or replace function private.enqueue_storage_deletion(p_bucket text, p_names text[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.storage_deletion_queue (bucket_id, name)
  select p_bucket, n
    from unnest(coalesce(p_names, '{}')) as n
   where n ~ '^[0-9a-f-]{36}/([0-9a-f-]{36}/)?[0-9a-f-]{36}\.(webp|jpg|gif|png|avif|pdf|txt|md|csv|json|rtf|doc|docx|xls|xlsx|ppt|pptx|hwp|hwpx|odt|ods|odp|epub|zip|7z|rar|gz|tar|mp3|wav|m4a|ogg|flac|mp4|mov|webm)$'
  on conflict (bucket_id, name) do nothing;
$$;

create function private.cleanup_unused_post_media()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refs  text[];
  v_names text[];
  v_total integer := 0;
  v_bucket text;
begin
  -- 쓰이는 주소 모두: "버킷/경로" (블록 종류와 상관없이 내용 어디에 있든)
  select coalesce(array_agg(distinct m[1] || '/' || m[2]), '{}') into v_refs
    from (
      select content::text t from public.stack_posts
      union all select content::text from public.stack_comments where content is not null
      union all select content::text from public.stack_post_drafts
      union all select content::text from public.stack_homes
      union all select content::text from private.hidden_comments
      union all select snapshot::text from public.reports where snapshot is not null
      union all select config::text from public.stack_widgets
    ) s
    cross join lateral regexp_matches(s.t, '/storage/v1/object/public/(post-media|post-files)/([0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+)', 'g') m;

  -- 안전장치: 글에 우리 주소가 있는데 하나도 못 찾았다면(뽑기가 고장) 아무것도 지우지 않음
  if cardinality(v_refs) = 0
     and exists (select 1 from public.stack_posts where content::text like '%/object/public/post-media/%' or content::text like '%/object/public/post-files/%') then
    raise warning 'cleanup_unused_post_media: 쓰이는 주소를 찾지 못해 건너뜀';
    return 0;
  end if;

  foreach v_bucket in array array['post-media', 'post-files'] loop
    select coalesce(array_agg(x.name), '{}') into v_names
      from (
        select o.name from storage.objects o
         where o.bucket_id = v_bucket
           and o.created_at < now() - interval '1 day'
           and o.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+$'
           and not ((v_bucket || '/' || o.name) = any (v_refs))
         limit 500
      ) x;
    perform private.enqueue_storage_deletion(v_bucket, v_names);
    v_total := v_total + cardinality(v_names);
  end loop;
  return v_total;
end;
$$;
revoke all on function private.cleanup_unused_post_media() from public, anon, authenticated;

-- 하루에 한 번 (새벽, 다른 정리 작업과 겹치지 않게). 실제 삭제는 10분마다 도는 삭제 목록 처리가 함
select cron.schedule('stack-cleanup-post-media', '37 4 * * *', $$select private.cleanup_unused_post_media()$$);
