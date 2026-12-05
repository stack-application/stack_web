import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronsRight, Menu, MessageCircle, Search, X } from 'lucide-react';
import { useUserId } from '@/features/auth/session';
import { useUnreadMessages } from '@/features/messages/api';
import { Link, useLocation, useNavigate } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { useBoards } from '@/features/stacks/boards/api';
import { useStackParts } from '@/features/stacks/home/parts';
import type { StackSummary } from '@/features/stacks/types';
import { firstPick, readBoardsConfig, specialOf } from '@/features/widgets/boards/boardsConfig';
import { useSignals } from '@/features/widgets/links';
import { useCurrentStack } from './sidebar/StackPanel';
import { IconButton } from '@/components/ui/IconButton';
import { StackWordmark } from '@/components/StackLogo';
import { Tooltip } from '@/components/ui/Tooltip';
import { openSearch } from '@/features/search/SearchPalette';
import { modLabel } from '@/hooks/useHotkey';
import { useIsDesktop, useIsPhone } from '@/hooks/useMediaQuery';
import { spring } from '@/lib/motion';
import { useDrawer, useLastAppPath, usePeek, useSidebar } from '@/stores/ui';

/** 휴대폰 일반 화면 상단 바: Stack 로고 · 검색 (데스크톱 · 태블릿은 헤더 없음. 페이지 이름은 본문 제목으로) */
export function TopBar() {
  const isPhone = useIsPhone();

  return (
    <header className="shrink-0 border-b border-border bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex h-12 items-center gap-1 px-2 lg:px-3">
        <Link to="/" aria-label="Stack 홈" className="grid h-9 place-items-center rounded-lg px-1.5 text-text">
          <StackWordmark className="h-5 w-auto" />
        </Link>

        {/* 휴대폰: 오른쪽에 메시지 · 검색 (데스크톱·태블릿은 사이드바에 있음) */}
        {isPhone && <PhoneMessages />}
        {isPhone && (
          <motion.span whileTap={{ scale: 0.9 }} transition={spring.snappy}>
            <button
              type="button"
              aria-label="검색"
              aria-haspopup="dialog"
              onClick={openSearch}
              className="grid size-9 place-items-center rounded-lg text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
            >
              <Search className="size-[19px]" />
            </button>
          </motion.span>
        )}
      </div>
    </header>
  );
}

/** 휴대폰 머리의 메시지 버튼 (안 읽은 메시지가 있으면 점) */
function PhoneMessages() {
  const uid = useUserId();
  const unread = useUnreadMessages().data ?? 0;
  return (
    <motion.span className="ml-auto" whileTap={{ scale: 0.9 }} transition={spring.snappy}>
      {uid && (
        <Link
          to="/messages"
          aria-label={unread ? `메시지 (안 읽은 ${unread}개)` : '메시지'}
          className="relative grid size-9 place-items-center rounded-lg text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
        >
          <MessageCircle className="size-[19px]" />
          <motion.span
            aria-hidden
            initial={false}
            animate={{ scale: unread ? 1 : 0, opacity: unread ? 1 : 0 }}
            transition={spring.snappy}
            className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-bg"
          />
        </Link>
      )}
    </motion.span>
  );
}

/** 집중 화면(Stack 만들기 등) 헤더: 닫기 + 제목. 닫으면 들어오기 전 화면으로 */
export function FocusHeader({ title }: { title: string }) {
  const navigate = useNavigate();
  const back = useLastAppPath((s) => s.path);
  return (
    <header className="border-b border-border bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex h-11 items-center gap-2 px-2">
        <Tooltip label="닫기" side="bottom">
          <IconButton aria-label={`${title} 닫기`} onClick={() => navigate(back)} className="size-7">
            <X className="size-4" />
          </IconButton>
        </Tooltip>
        <div className="h-4 w-px bg-border" />
        <h1 className="truncate text-[14px] font-medium">{title}</h1>
      </div>
    </header>
  );
}

/**
 * 휴대폰 Stack 상단 바: 나가기 · 로고 · 이름 · 지금 보는 곳(게시판 · 설정) · 메뉴(서랍).
 * 데스크톱 · 태블릿은 사이드바 위쪽에 같은 내용이 있어서 헤더 없음.
 */
export function StackTopBar() {
  const { stack } = useCurrentStack();
  const navigate = useNavigate();
  const back = useLastAppPath((s) => s.path);
  return (
    <header className="shrink-0 border-b border-border bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex h-12 items-center gap-1 px-1.5">
        <motion.span whileTap={{ scale: 0.9 }} transition={spring.snappy}>
          <IconButton aria-label="Stack 나가기" onClick={() => navigate(back)} className="size-9 text-text-muted">
            <ArrowLeft className="size-[19px]" />
          </IconButton>
        </motion.span>
        {stack ? <StackTitle stack={stack} /> : <div className="flex-1" />}
        {/* Stack 메뉴 (서랍: 검색 · 글쓰기 · 게시판 · 설정) */}
        <motion.span whileTap={{ scale: 0.9 }} transition={spring.snappy}>
          <button
            type="button"
            aria-label="Stack 메뉴 열기"
            aria-haspopup="dialog"
            onClick={() => useDrawer.getState().setOpen(true)}
            className="grid size-9 place-items-center rounded-lg text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
          >
            <Menu className="size-[20px]" />
          </button>
        </motion.span>
      </div>
    </header>
  );
}

/** 로고 · 이름 · 지금 보는 곳. 누르면 Stack 첫 화면 */
function StackTitle({ stack }: { stack: StackSummary }) {
  const { pathname } = useLocation();
  const parts = useStackParts(stack);
  const { data } = useBoards(stack.id);
  const boards = data?.boards ?? [];
  const picked = useSignals((s) => s.board[parts.nav.id]) ?? firstPick(readBoardsConfig(parts.nav.config), boards);
  const onSettings = pathname.startsWith(`/s/${stack.slug}/settings`);
  const place = onSettings ? '설정' : (specialOf(picked)?.label ?? boards.find((b) => b.id === picked)?.name ?? '');

  return (
    <Link to={`/s/${stack.slug}`} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors active:bg-surface-2">
      <motion.span
        className="size-8 shrink-0 overflow-hidden text-[14px]"
        style={{ borderRadius: 8 }}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={spring.smooth}
      >
        <StackAvatar name={stack.name} icon={stack.icon} />
      </motion.span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-tight font-semibold tracking-tight">{stack.name}</span>
        <span className="relative block h-4 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={place}
              className="block truncate text-[12px] leading-4 text-text-subtle"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={spring.snappy}
            >
              {place}
            </motion.span>
          </AnimatePresence>
        </span>
      </span>
    </Link>
  );
}

/** 데스크톱에서 사이드바를 접었을 때 왼쪽 위에 뜨는 펼치기 버튼 (헤더가 없어서 본문 위에 띄움) */
export function SidebarExpandButton({ hidden = false }: { hidden?: boolean }) {
  const isDesktop = useIsDesktop();
  const collapsed = useSidebar((s) => s.collapsed);
  const setCollapsed = useSidebar((s) => s.setCollapsed);
  const peek = usePeek.getState();
  return (
    <AnimatePresence initial={false}>
      {isDesktop && collapsed && !hidden && (
        <motion.div
          className="absolute top-2 left-2 z-30"
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={spring.smooth}
        >
          <Tooltip label="사이드바 펼치기" shortcut={`${modLabel} \\`} side="right">
            <IconButton
              aria-label="사이드바 펼치기"
              className="border border-border bg-bg/85 backdrop-blur-md"
              onPointerEnter={(e) => e.pointerType === 'mouse' && peek.show()}
              onPointerLeave={peek.hideSoon}
              onClick={() => {
                peek.hide();
                setCollapsed(false);
              }}
            >
              <ChevronsRight className="size-4" />
            </IconButton>
          </Tooltip>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
