-- 테두리에는 빛 번짐을 쓰지 않음: '은은한 빛' 테두리 → '점선 회전' · 설명 맞추기
update public.shop_items set name = '점선 회전', description = '점선 테두리가 천천히 돌아요' where id = 'frame_glow';
update public.shop_items set description = '여러 색이 돌고 바깥 링은 반대로 돌아요' where id = 'frame_aurora';
