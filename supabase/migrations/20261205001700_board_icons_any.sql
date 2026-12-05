-- ─────────────────────────────────────────────────────────────────────────────
-- 게시판 아이콘: 정해진 16개 → 아이콘 이름이면 무엇이든 (예: 'house', 'gamepad-2')
--   · 형식만 검사 (영문 소문자 · 숫자 · 하이픈, 64자 이하). 화면은 모르는 이름이면 기본 아이콘으로
--   · 예전 짧은 이름은 정식 이름으로 바꿔 둠
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.stack_boards drop constraint stack_boards_icon_check;

update public.stack_boards
   set icon = case icon
                when 'message'  then 'message-square'
                when 'book'     then 'book-open'
                when 'help'     then 'circle-help'
                when 'gamepad'  then 'gamepad-2'
                when 'shopping' then 'shopping-bag'
                else icon
              end
 where icon in ('message', 'book', 'help', 'gamepad', 'shopping');

alter table public.stack_boards add constraint stack_boards_icon_check
  check (char_length(icon) <= 64 and icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
