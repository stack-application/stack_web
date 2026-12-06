-- 칭호 디자인 '왕관' → '보석' (소유자 표시와 헷갈리지 않게, id 는 그대로)
update public.shop_items set name = '보석', description = '금빛이 흐르는 보석 칭호' where id = 'title_crown';
