-- ─────────────────────────────────────────────────────────────────────────────
-- 글 사진 올리기 정책 고침: 저장소 정책은 로그인한 사용자 권한으로 돌아서 private 스키마 함수를 부를 수 없음
-- → public 함수로 옮김 (다른 저장소 정책과 같은 방식)
-- ─────────────────────────────────────────────────────────────────────────────

create function public.can_upload_post_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (storage.foldername(p_name))[2] = (select auth.uid())::text
     and exists (
       select 1 from public.stack_members m
         join public.stacks s on s.id = m.stack_id and s.deletion_scheduled_for is null
        where m.user_id = (select auth.uid())
          and m.stack_id::text = (storage.foldername(p_name))[1]);
$$;
revoke all on function public.can_upload_post_media(text) from public, anon;
grant execute on function public.can_upload_post_media(text) to authenticated;

drop policy "글 사진: 멤버가 자기 폴더에 올리기" on storage.objects;
create policy "글 사진: 멤버가 자기 폴더에 올리기"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and public.is_account_active() and public.can_upload_post_media(name));

drop function private.can_upload_post_media(text);
