-- 상점 개설 이벤트: 지금 있는 모든 계정에 2,000 포인트 (한 번)
-- · block_ledger.note: 내역에 보일 문구 (이벤트 이름 등, 40자)
alter table public.block_ledger add column note text check (note is null or char_length(note) <= 40);

select private.give_blocks(id, 2000, 'event') from public.profiles;
update public.block_ledger set note = '상점 개설 이벤트'
 where reason = 'event' and amount = 2000 and created_at = now();

update public.site_events
   set body = E'상점 개설 기념으로 모든 분께 2,000 포인트를 드렸어요.\n' || body
 where id = 'shop-open';
