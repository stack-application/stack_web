import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Bell, ChevronsRight, Compass, Newspaper, Plus, Search } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { StackLogo } from '@/components/StackLogo';
import { Pop } from '@/components/ui/Swap';
import { Tooltip } from '@/components/ui/Tooltip';
import { useMyStacks } from '@/features/stacks/queries';
import { modLabel } from '@/hooks/useHotkey';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { usePeek, useSidebar } from '@/stores/ui';
import { SidebarModeContext } from './context';
import { SidebarFooter } from './SidebarFooter';

/**
 * 얇은(아이콘) 사이드바. 기본 사이드바와 같은 메뉴를 아이콘 + 툴팁으로.
 * canExpand: 데스크톱에서 기본 사이드바로 펼치는 버튼 표시 (태블릿은 항상 얇게)
 */
export function SlimSidebar({ canExpand }: { canExpand: boolean }) {
  const { pathname } = useLocation();
  const { data: stacks } = useMyStacks();
  const setSlim = useSidebar((s) => s.setSlim);
  const peekOpen = usePeek((s) => s.open);
  const lastPointer = useRef('');

  return (
    <SidebarModeContext.Provider value="docked">
      <LayoutGroup id="docked">
        <nav aria-label="메뉴" className="flex h-full flex-col items-center bg-sidebar">
          <div className="flex h-12 shrink-0 items-center">
            <Tooltip label="Stack 홈">
              <Link to="/" aria-label="Stack 홈" className="grid size-10 place-items-center rounded-lg text-text outline-offset-0 transition-colors hover:bg-surface-2">
                <StackLogo className="h-[22px] w-auto" />
              </Link>
            </Tooltip>
          </div>

          <motion.div
            className="no-scrollbar flex w-full min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto pt-1 pb-3"
          >
            <SlimItem to="/search" label="검색" shortcut={`${modLabel} K`} active={pathname === '/search'}>
              <Search className="size-[18px]" />
            </SlimItem>
            <SlimItem to="/" label="피드" active={pathname === '/'}>
              <Newspaper className="size-[18px]" />
            </SlimItem>
            <SlimItem to="/notifications" label="알림" active={pathname === '/notifications'}>
              <Bell className="size-[18px]" />
            </SlimItem>
            <SlimItem to="/explore" label="Stack 탐색" active={pathname.startsWith('/explore')}>
              <Compass className="size-[18px]" />
            </SlimItem>

            <div className="my-2 h-px w-7 shrink-0 bg-border" />

            <AnimatePresence initial={false}>
              {stacks?.map((s) => (
                <motion.div
                  key={s.id}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={spring.smooth}
                >
                  <Tooltip label={s.name}>
                    <Link
                      to={`/s/${s.slug}`}
                      aria-label={s.unread ? `${s.name} (새 글 ${s.unread}개)` : s.name}
                      className="relative grid size-10 place-items-center rounded-lg outline-offset-0 transition-colors duration-150 hover:bg-surface-2"
                    >
                      <motion.span
                        layoutId={`stack-avatar-${s.id}`}
                        className="size-7 overflow-hidden text-sm"
                        style={{ borderRadius: 7 }}
                        transition={spring.smooth}
                      >
                        <StackAvatar name={s.name} icon={s.icon} />
                      </motion.span>
                      <Pop
                        show={s.mentions > 0}
                        className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-bg ring-2 ring-sidebar"
                      >
                        {s.mentions > 9 ? '9+' : s.mentions}
                      </Pop>
                      <Pop show={s.mentions === 0 && s.unread > 0} className="absolute top-1 right-1 size-2 rounded-full bg-accent ring-2 ring-sidebar">
                        {null}
                      </Pop>
                    </Link>
                  </Tooltip>
                </motion.div>
              ))}
            </AnimatePresence>

            <SlimItem to="/new" label="Stack 만들기" active={pathname === '/new'}>
              <Plus className="size-[18px]" />
            </SlimItem>
          </motion.div>

          {/* 태블릿: 옆에 전체 사이드바를 띄워 보기 (마우스면 올리기만 해도) */}
          {!canExpand && (
            <Tooltip label="전체 메뉴">
              <button
                type="button"
                data-flyout-trigger
                aria-label="전체 메뉴 보기"
                aria-expanded={peekOpen}
                onPointerDown={(e) => (lastPointer.current = e.pointerType)}
                onClick={() => {
                  // 마우스: 올리는 순간 이미 열리므로 클릭은 항상 '열기'. 터치/키보드: 열기·닫기 전환
                  if (lastPointer.current === 'mouse' || !peekOpen) usePeek.getState().show();
                  else usePeek.getState().hide();
                  lastPointer.current = '';
                }}
                onPointerEnter={(e) => e.pointerType === 'mouse' && usePeek.getState().show()}
                onPointerLeave={(e) => e.pointerType === 'mouse' && usePeek.getState().hideSoon()}
                className={cn(
                  'mb-1 grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface-2 hover:text-text',
                  peekOpen ? 'bg-surface-2 text-text' : 'text-text-subtle',
                )}
              >
                <motion.span animate={{ rotate: peekOpen ? 180 : 0 }} transition={spring.snappy} className="grid">
                  <ChevronsRight className="size-4" />
                </motion.span>
              </button>
            </Tooltip>
          )}
          {canExpand && (
            <Tooltip label="사이드바 넓게 보기">
              <button
                type="button"
                aria-label="사이드바 넓게 보기"
                onClick={() => setSlim(false)}
                className="mb-1 grid size-8 place-items-center rounded-lg text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
              >
                <ChevronsRight className="size-4" />
              </button>
            </Tooltip>
          )}
          <motion.div className="w-full">
            <SidebarFooter compact />
          </motion.div>
        </nav>
      </LayoutGroup>
    </SidebarModeContext.Provider>
  );
}

function SlimItem({ to, label, shortcut, active, children }: { to: string; label: string; shortcut?: string; active: boolean; children: ReactNode }) {
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <Link
        to={to}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative grid size-10 place-items-center rounded-lg outline-offset-0 transition-colors duration-150',
          active ? 'text-text' : 'text-text-subtle hover:text-text',
        )}
      >
        {active ? (
          <motion.span layoutId="nav-active" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />
        ) : (
          <span className="absolute inset-0 z-0 rounded-lg bg-surface-2 opacity-0 transition-opacity duration-150 group-hover:opacity-60" />
        )}
        <span className="relative z-10">{children}</span>
      </Link>
    </Tooltip>
  );
}
