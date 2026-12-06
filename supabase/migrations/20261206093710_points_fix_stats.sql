-- 포인트(블록): 글 · 댓글 트리거가 찾는 멤버 수 표는 public.stack_stats · 화면 이름은 '포인트'

create or replace function private.on_post_blocks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select member_count from public.stack_stats where stack_id = new.stack_id), 0) >= 5
     and private.blocks_today(new.author_id, 'post') < 50 then
    perform private.give_blocks(new.author_id, 5, 'post', new.id);
  end if;
  return null;
end;
$$;

create or replace function private.on_comment_blocks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_id is not null
     and coalesce((select member_count from public.stack_stats where stack_id = new.stack_id), 0) >= 5
     and private.blocks_today(new.author_id, 'comment') < 30 then
    perform private.give_blocks(new.author_id, 1, 'comment', new.id);
  end if;
  return null;
end;
$$;

update public.site_events
   set summary = '활동하며 포인트를 모아 프로필 테두리 · 닉네임 효과 · 칭호로 꾸며 보세요.',
       body = E'모든 분께 시작 포인트 100을 드렸어요.\n매일 출석하면 10포인트, 7일 연속이면 30포인트를 더 받아요.\n글을 쓰면 5포인트, 댓글은 1포인트, 내 글에 좋아요를 받으면 2포인트예요. (멤버 5명 이상인 Stack, 하루 한도 있음)\n모은 포인트는 상점에서 프로필 테두리 · 닉네임 효과 · 칭호로 바꿀 수 있어요.'
 where id = 'shop-open';
