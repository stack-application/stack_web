-- '이중 링' 테두리 판매 중지 (가진 사람은 그대로 — 화면은 테두리 없이) · 오로라 설명 맞추기
update public.shop_items set active = false where id = 'frame_double';
update public.shop_items set description = '굵은 무지개 링 위로 광택이 지나가요' where id = 'frame_aurora';
