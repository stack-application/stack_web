-- 상점: 움직이는 테두리 추가 (싼 것은 가만히, 비쌀수록 움직임) · 설명 맞추기
update public.shop_items set description = '포인트 색 한 줄 테두리 (가만히)' where id = 'frame_ring';
update public.shop_items set description = '두 겹으로 감싼 테두리 (가만히)' where id = 'frame_double';
update public.shop_items set description = '숨 쉬듯 빛이 번졌다 잦아들어요' where id = 'frame_glow';
update public.shop_items set description = '금빛이 테두리를 돌며 반짝여요' where id = 'frame_gold';
update public.shop_items set sort = 60 where id = 'frame_rainbow';
insert into public.shop_items (id, kind, name, description, price, sort) values
  ('frame_comet', 'frame', '혜성', '빛줄기가 테두리를 따라 돌아요', 1600, 45),
  ('frame_aurora', 'frame', '오로라', '여러 색이 돌고 바깥으로 빛무리가 번져요', 3000, 70);
