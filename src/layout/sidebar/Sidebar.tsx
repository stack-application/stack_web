import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Bell, Compass, Newspaper, Plus, Search } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { CountBadge } from '@/components/ui/CountBadge';
import { Swap } from '@/components/ui/Swap';
import { StackAvatar } from '@/components/StackAvatar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useMyStacks } from '@/features/stacks/queries';
import { modLabel } from '@/hooks/useHotkey';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { SidebarModeContext, type SidebarMode } from './context';
import { NavItem, NavSectionLabel } from './NavItem';
import { PanelHeader } from './PanelHeader';
import { SidebarFooter } from './SidebarFooter';

/**
 * 일반 사이드바. 데스크톱 고정 / 잠깐 보기 / 모바일 서랍이 모두 이 컴포넌트를 쓴다.
 * (Stack 안에 들어가면 사이드바는 통째로 숨겨진다 — AppShell 참고)
 */
export function Sidebar({ mode }: { mode: SidebarMode }) {
  const { pathname } = useLocation();

  return (
    <SidebarModeContext.Provider value={mode}>
      {/* 모드별로 layoutId 공간을 분리 (고정/잠깐 보기가 동시에 존재해도 선택 표시가 섞이지 않게) */}
      <LayoutGroup id={mode}>
        <div className="flex h-full flex-col bg-sidebar">
          <PanelHeader />

          <motion.div className="px-2 pb-1">
            <Link
              to="/search"
              className="flex h-8 items-center gap-2 rounded-lg border border-border bg-bg px-2.5 text-[13px] text-text-subtle transition-colors duration-150 hover:border-border-strong hover:text-text-muted"
            >
              <Search className="size-3.5 shrink-0" />
              <span className="flex-1 truncate">검색</span>
              <kbd className="hidden font-sans text-[11px] lg:inline">{modLabel} K</kbd>
            </Link>
          </motion.div>

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-4">
            <motion.nav aria-label="메뉴" className="flex flex-col gap-px">
              <NavItem to="/" icon={<Newspaper className="size-4" />} label="피드" active={pathname === '/'} />
              <NavItem to="/notifications" icon={<Bell className="size-4" />} label="알림" active={pathname === '/notifications'} />
              <NavItem to="/explore" icon={<Compass className="size-4" />} label="Stack 탐색" active={pathname.startsWith('/explore')} />
            </motion.nav>
            <MyStacks />
          </div>

          <motion.div>
            <SidebarFooter />
          </motion.div>
        </div>
      </LayoutGroup>
    </SidebarModeContext.Provider>
  );
}

function MyStacks() {
  const { data: stacks, isPending } = useMyStacks();

  return (
    <motion.section aria-label="내 Stack" className="mt-3">
      <NavSectionLabel
        action={
          <Tooltip label="Stack 만들기" side="right">
            <Link
              to="/new"
              aria-label="Stack 만들기"
              className="grid size-6 place-items-center rounded-md text-text-subtle transition-colors duration-150 hover:bg-surface-2 hover:text-text"
            >
              <Plus className="size-3.5" />
            </Link>
          </Tooltip>
        }
      >
        내 Stack
      </NavSectionLabel>

      <Swap id={isPending ? 'loading' : 'list'}>
      {isPending ? (
        <div className="flex flex-col gap-1.5 px-2 pt-1">
          {[70, 55, 80].map((w) => (
            <div key={w} className="h-6 animate-pulse rounded-md bg-surface-2" style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-px">
          <AnimatePresence initial={false}>
            {stacks?.map((s) => (
              <motion.li
                key={s.id}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={spring.smooth}
              >
                <Link
                  to={`/s/${s.slug}`}
                  className={cn(
                    'group flex h-9 items-center gap-2.5 rounded-lg px-2 text-[14px] transition-colors duration-150 hover:bg-surface-2/70',
                    s.unread > 0 ? 'font-medium text-text' : 'text-text-muted hover:text-text',
                  )}
                >
                  {/* Stack 헤더의 아이콘과 layoutId 공유 → 들어가고 나올 때 아이콘이 날아가 붙는다 */}
                  <motion.span
                    layoutId={`stack-avatar-${s.id}`}
                    className="size-6 shrink-0 overflow-hidden text-[13px]"
                    style={{ borderRadius: 6 }}
                    transition={spring.smooth}
                  >
                    <StackAvatar name={s.name} icon={s.icon} />
                  </motion.span>
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <CountBadge count={s.mentions} tone="danger" label="나를 언급" />
                  <CountBadge count={s.unread} tone="muted" label="새 글" />
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      </Swap>
    </motion.section>
  );
}
