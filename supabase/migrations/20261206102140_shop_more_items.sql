-- 상점: 컨셉별 물건 추가 (테두리 · 닉네임 효과 · 칭호 디자인) · 순서는 가격 순
insert into public.shop_items (id, kind, name, description, price) values
  -- 테두리 (싼 것은 가만히, 비쌀수록 움직임 · 빛 번짐 없음)
  ('frame_mint', 'frame', '민트', '산뜻한 민트색 한 줄 (가만히)', 350),
  ('frame_coral', 'frame', '코랄', '따뜻한 코랄색 한 줄 (가만히)', 350),
  ('frame_sunny', 'frame', '햇살', '노란 햇살색 한 줄 (가만히)', 400),
  ('frame_split', 'frame', '투톤', '두 가지 색이 반씩 (가만히)', 600),
  ('frame_dots', 'frame', '도트', '콕콕 찍힌 점 테두리 (가만히)', 700),
  ('frame_pulse', 'frame', '두근두근', '심장처럼 콩닥콩닥 뛰어요', 1100),
  ('frame_twin', 'frame', '쌍둥이 별', '두 줄기가 마주 보며 돌아요', 1400),
  ('frame_candy', 'frame', '캔디', '사탕 줄무늬가 빙글빙글', 1800),
  ('frame_sunset', 'frame', '노을', '노을빛이 천천히 돌아요', 2200),
  ('frame_galaxy', 'frame', '은하수', '여러 색 위로 별가루가 반대로 돌아요', 3500),
  -- 닉네임 효과
  ('effect_mint', 'effect', '민트', '민트색 이름', 250),
  ('effect_coral', 'effect', '코랄', '코랄색 이름', 250),
  ('effect_accent', 'effect', '포인트 색', '포인트 색 이름', 300),
  ('effect_ice', 'effect', '얼음', '차가운 빛이 스쳐 지나가요', 1000),
  ('effect_wave', 'effect', '물결', '푸른 물결이 흘러요', 1200),
  ('effect_sunset', 'effect', '노을', '노을빛이 흘러요', 1300),
  ('effect_neon', 'effect', '네온', '네온사인처럼 빛나요', 1800),
  ('effect_galaxy', 'effect', '은하수', '여러 색이 흐르고 은은하게 빛나요', 3200),
  -- 칭호 디자인 (글자는 직접)
  ('title_coffee', 'title', '커피', '따뜻한 커피 한 잔', 400),
  ('title_cloud', 'title', '구름', '구름이 둥실둥실 떠요', 500),
  ('title_moon', 'title', '달밤', '달빛 어린 밤 칭호', 600),
  ('title_heart', 'title', '하트', '하트가 콩닥콩닥 뛰어요', 700),
  ('title_music', 'title', '음표', '음표가 흔들흔들', 900),
  ('title_bolt', 'title', '번개', '번개가 번쩍이는 칭호', 1500),
  ('title_rocket', 'title', '로켓', '로켓이 날아오르는 칭호', 2200),
  ('title_galaxy', 'title', '은하수', '테두리 · 글자에 은하수가 흘러요', 3500);

update public.shop_items set sort = price;
