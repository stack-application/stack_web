-- 갤러리 블록 (사진 여러 장 묶음): { type: 'gallery', attrs: { images: [{ src, width, height }] } }
-- · 대표 사진(post_thumb): 사진 블록뿐 아니라 갤러리 속 사진도 글 순서대로
-- · 환영 메시지 저장: 갤러리 속 사진도 그 Stack 저장소 것만
-- (사진 정리 cleanup_unused_post_media 는 내용 글자에서 주소를 찾으므로 그대로 찾음)

create or replace function private.post_thumb(p_content jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_src    text;
  v_prefix text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/post-media/';
  v_path   text;
begin
  for v_src in
    select x.src
      from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image" || @.type == "gallery")') with ordinality n (node, i)
      cross join lateral (
        select n.node -> 'attrs' ->> 'src' as src, 0 as j where n.node ->> 'type' = 'image'
        union all
        select g.img ->> 'src', g.j
          from jsonb_array_elements(case when n.node ->> 'type' = 'gallery' and jsonb_typeof(n.node -> 'attrs' -> 'images') = 'array'
                                         then n.node -> 'attrs' -> 'images' else '[]'::jsonb end) with ordinality g (img, j)
      ) x
     order by n.i, x.j
     limit 10
  loop
    if v_src like v_prefix || '%' then
      v_path := substr(v_src, char_length(v_prefix) + 1);
      if v_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then
        return v_path;
      end if;
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function private.post_thumb(jsonb) from public, anon, authenticated;

create or replace function public.save_stack_welcome(p_stack uuid, p_enabled boolean, p_content jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_base text := (select value from private.config where key = 'project_url') || '/storage/v1/object/public/';
begin
  if v_uid is null or not public.is_account_active() or not public.has_stack_permission(p_stack, 'manage_info') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.stacks where id = p_stack and deletion_scheduled_for is not null) then
    raise exception 'stack_pending_deletion' using errcode = 'P0001';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' or p_content ->> 'type' <> 'doc' or octet_length(p_content::text) > 200000 then
    raise exception 'invalid_welcome' using errcode = 'P0001';
  end if;
  -- 사진 · 파일(갤러리 속 사진도)은 이 Stack 의 저장소 것만
  if exists (
    select 1
      from (
        select s from jsonb_path_query(p_content, 'strict $.** ? (@.type == "image" || @.type == "file").attrs.src') s
        union all
        select s from jsonb_path_query(p_content, 'lax $.** ? (@.type == "gallery").attrs.images.src') s
      ) q
     where q.s #>> '{}' is null
        or (left(q.s #>> '{}', char_length(v_base || 'post-media/' || p_stack::text || '/')) <> v_base || 'post-media/' || p_stack::text || '/'
            and left(q.s #>> '{}', char_length(v_base || 'post-files/' || p_stack::text || '/')) <> v_base || 'post-files/' || p_stack::text || '/')
  ) then
    raise exception 'invalid_welcome' using errcode = 'P0001';
  end if;
  insert into public.stack_welcomes (stack_id, enabled, content, updated_by, updated_at)
  values (p_stack, coalesce(p_enabled, false), p_content, v_uid, now())
  on conflict (stack_id) do update set enabled = excluded.enabled, content = excluded.content, updated_by = excluded.updated_by, updated_at = now();
  perform private.audit(p_stack, 'welcome.update', null, jsonb_build_object('enabled', coalesce(p_enabled, false)));
end;
$$;
revoke all on function public.save_stack_welcome(uuid, boolean, jsonb) from public, anon;
grant execute on function public.save_stack_welcome(uuid, boolean, jsonb) to authenticated;
