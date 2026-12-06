-- 사진 테두리(링) → 사진 둘레 스티커 장식 '사진 꾸미기' (id · 가격 · 가진 사람은 그대로, 이름 · 설명만)
update public.shop_items as s set name = v.name, description = v.description
  from (values
    ('frame_ring', '하트 하나', '사진 옆에 하트 하나 (가만히)'),
    ('frame_mint', '새잎', '아래에 새잎 두 장 (가만히)'),
    ('frame_coral', '꽃 한 송이', '머리 위에 꽃 한 송이 (가만히)'),
    ('frame_sunny', '햇님', '쨍한 햇님 (가만히)'),
    ('frame_split', '별 둘', '별 두 개 (가만히)'),
    ('frame_dots', '구름', '몽실몽실 구름 (가만히)'),
    ('frame_glow', '음표', '음표가 둥실둥실 떠요'),
    ('frame_pulse', '두근두근', '하트가 콩닥콩닥 뛰어요'),
    ('frame_gold', '반짝반짝', '반짝이가 반짝여요'),
    ('frame_twin', '별빛', '별들이 반짝여요'),
    ('frame_comet', '눈송이', '눈송이가 내려요'),
    ('frame_candy', '사탕', '사탕이 흔들흔들'),
    ('frame_rainbow', '무지개 구름', '무지개 옆으로 구름이 둥실'),
    ('frame_sunset', '벚꽃', '벚꽃잎이 흩날려요'),
    ('frame_aurora', '러브레터', '하트 눈 말풍선과 하트가 콩닥콩닥'),
    ('frame_galaxy', '은하수', '행성과 별이 사진 둘레를 돌아요')
  ) as v(id, name, description)
 where s.id = v.id;
