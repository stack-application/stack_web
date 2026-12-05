-- 게시판 아이콘: 아이콘 이름(예: 'house') 또는 이모지 하나(예: '🍰')
--   · 이모지: 16자 이하, ASCII 가 아닌 글자가 하나 이상, 공백 · 제어 문자 · 꺾쇠 · 따옴표 등은 안 됨

alter table public.stack_boards drop constraint stack_boards_icon_check;
alter table public.stack_boards add constraint stack_boards_icon_check
  check (
    char_length(icon) <= 64
    and (
      icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or (
        char_length(icon) <= 16
        and icon ~ '[^\x01-\x7f]'
        and icon !~ '[[:space:][:cntrl:]<>"''&\\/]'
      )
    )
  );
