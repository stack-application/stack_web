import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronsRight } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { IconButton } from '@/components/ui/IconButton';
import { StackAvatar } from '@/components/StackAvatar';
import { StackLogo } from '@/components/StackLogo';
import { Tooltip } from '@/components/ui/Tooltip';
import { useStack } from '@/features/stacks/queries';
import { modLabel } from '@/hooks/useHotkey';
import { useIsDesktop, useIsPhone } from '@/hooks/useMediaQuery';
import { spring } from '@/lib/motion';
import { useLastAppPath, usePeek, useSidebar } from '@/stores/ui';

const PAGE_TITLES: Record<string, string> = {
  '/': '피드',
  '/notifications': '알림',
  '/explore': 'Stack 탐색',
  '/search': '검색',
  '/new': 'Stack 만들기',
  '/settings': '설정',
};

/** 일반 화면 상단 바: (모바일) 메뉴 버튼 · (접혔을 때) 펼치기 버튼 · 현재 페이지 이름 */
export function TopBar() {
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const collapsed = useSidebar((s) => s.collapsed);
  const setCollapsed = useSidebar((s) => s.setCollapsed);
  const isPhone = useIsPhone();
  const peek = usePeek.getState();
  const title = PAGE_TITLES[pathname] ?? '페이지';

  return (
    <header className="shrink-0 border-b border-border bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex h-12 items-center gap-1 px-2 lg:px-3">
        {isPhone && (
          <Link to="/" aria-label="Stack 홈" className="mr-1 grid size-8 place-items-center rounded-lg text-text">
            <StackLogo className="h-5 w-auto" />
          </Link>
        )}
        <AnimatePresence initial={false}>
          {isDesktop && collapsed && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 'auto', opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={spring.smooth}
              className="overflow-hidden"
            >
              <Tooltip label="사이드바 펼치기" shortcut={`${modLabel} \\`} side="bottom">
                <IconButton
                  aria-label="사이드바 펼치기"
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

        <AnimatePresence mode="popLayout" initial={false}>
          <motion.h1
            key={title}
            className="truncate px-1.5 text-[14px] font-medium"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={spring.snappy}
          >
            {title}
          </motion.h1>
        </AnimatePresence>
      </div>
    </header>
  );
}

/**
 * Stack 안: 얇은 헤더 하나만 — 나가기 + Stack 이름.
 * Stack 아이콘은 사이드바의 같은 아이콘과 layoutId 를 공유해, 들어올 때 사이드바에서 날아와 붙는다.
 */
export function StackHeader({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const back = useLastAppPath((s) => s.path);
  const { data: stack } = useStack(slug);

  return (
    <header className="border-b border-border bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex h-11 items-center gap-2 px-2">
        <Tooltip label="나가기" side="bottom">
          <IconButton aria-label="Stack 나가기" onClick={() => navigate(back)} className="size-7">
            <ArrowLeft className="size-4" />
          </IconButton>
        </Tooltip>
        <div className="h-4 w-px bg-border" />
        {stack && (
          <div className="flex min-w-0 items-center gap-2">
            <motion.span
              layoutId={`stack-avatar-${stack.id}`}
              className="size-5 shrink-0 overflow-hidden text-[11px]"
              style={{ borderRadius: 6 }}
              transition={spring.smooth}
            >
              <StackAvatar name={stack.name} icon={stack.icon} />
            </motion.span>
            <motion.h1
              key={stack.id}
              className="truncate text-[14px] font-medium"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...spring.smooth, delay: 0.08 }}
            >
              {stack.name}
            </motion.h1>
          </div>
        )}
      </div>
    </header>
  );
}
