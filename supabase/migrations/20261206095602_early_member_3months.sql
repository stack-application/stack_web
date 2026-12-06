-- 초기 멤버 배지 이벤트: 기간 3개월 (2027년 3월 6일까지 가입)
update public.site_events
   set ends_at = '2027-03-07 00:00:00+09',
       summary = '지금부터 세 달 안에 가입하면 ''초기 멤버'' 배지를 드려요.'
 where id = 'early-member';
