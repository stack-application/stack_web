-- 설명의 '(가만히)' 빼기 (움직이는 물건에는 '움직임' 표시가 따로 있어서)
update public.shop_items set description = btrim(replace(description, '(가만히)', '')) where description like '%(가만히)%';
