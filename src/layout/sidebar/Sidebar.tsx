import { useQueryClient } from '@tanstack/react-query';
import { Kbd } from '@/components/ui/Kbd';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Bell, Bookmark, ChevronRight, PartyPopper, ShoppingBag, Clock3, Compass, MessageCircle, Newspaper, Plus, Search, ShieldCheck, UserPlus } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { CountBadge } from '@/components/ui/CountBadge';
import { Pop, Swap } from '@/components/ui/Swap';
import { StackAvatar } from '@/components/StackAvatar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useAuth } from '@/features/auth/session';
import { openSearch } from '@/features/search/SearchPalette';
import { groupStacks, useMyStacks } from '@/features/stacks/queries';
import type { StackSummary } from '@/features/stacks/types';
import { modLabel } from '@/hooks/useHotkey';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { SidebarModeContext, type SidebarMode } from './context';
import { NavItem, NavSectionLabel } from './NavItem';
import { DashedBorder } from '@/components/ui/DashedBorder';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { PanelHeader } from './PanelHeader';
import { SidebarFooter } from './SidebarFooter';
import { StackPanel, useCurrentStack } from './StackPanel';
import { FadeIn, PanelSwap } from './PanelSwap';
import { useStackIconLayoutId } from './stackIconShare';
import { prefetchBoards } from '@/features/stacks/boards/api';
import { useUnreadCount } from '@/features/notifications/api';
import { useUnreadMessages } from '@/features/messages/api';
import { useFriends } from '@/features/friends/api';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { useIsSiteAdmin } from '@/features/reports/api';

/**
 * 사이드바. 데스크톱 고정 / 잠깐 보기 / 태블릿 띄워 보기 / 휴대폰 서랍이 모두 이 컴포넌트를 쓴다.
 * Stack 안에서는 내용이 Stack 메뉴로 바뀐다 (StackPanel).
 */
export function Sidebar({ mode }: { mode: SidebarMode }) {
  const { pathname } = useLocation();
  const unreadNotes = useUnreadCount().data ?? 0;
  const unreadMessages = useUnreadMessages().data ?? 0;
  const isAdmin = !!useIsSiteAdmin().data;
  const uid = useAuth((s) => s.session?.user.id);
  const { slug: stackSlug, stack } = useCurrentStack();

  return (
    <SidebarModeContext.Provider value={mode}>
      {/* 모드별로 layoutId 공간을 분리 (고정/잠깐 보기가 동시에 존재해도 선택 표시가 섞이지 않게) */}
      <LayoutGroup id={mode}>
        <div className="flex h-full flex-col bg-sidebar">
          <PanelHeader />

          {/* Stack 안에서는 Stack 메뉴 (나가기 · 글쓰기 · 게시판 / 설정 메뉴) */}
          <PanelSwap id={stackSlug ? `stack:${stackSlug}` : 'app'} fill>
            {stackSlug ? (
              stack ? (
                <StackPanel stack={stack} />
              ) : (
                <div className="flex-1" />
              )
            ) : (
              <>
                <FadeIn className="px-3 pb-2">
                  <button
                    type="button"
                    onClick={openSearch}
                    aria-haspopup="dialog"
                    className="flex h-10 w-full items-center gap-2.5 rounded-lg border border-border bg-bg px-3 text-left text-[14px] text-text-subtle transition-colors duration-150 hover:border-border-strong hover:text-text-muted"
                  >
                    <Search className="size-4 shrink-0" />
                    <span className="flex-1 truncate">검색</span>
                    <Kbd keys={[modLabel, 'K']} className="hidden lg:inline-flex" />
                  </button>
                </FadeIn>

                <ScrollArea outerClassName="flex-1" className="px-3 pt-1 pb-6">
                  <motion.nav
                    aria-label="메뉴"
                    className="flex flex-col gap-0.5"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...spring.smooth, delay: 0.03 }}
                  >
                    <NavItem to="/" icon={<Newspaper className="size-4" />} label="피드" active={pathname === '/'} />
                    <NavItem to="/notifications" icon={<Bell className="size-4" />} label="알림" active={pathname === '/notifications'} unread={unreadNotes} badgeLabel="안 읽은 알림" />
                    <NavItem to="/messages" icon={<MessageCircle className="size-4" />} label="메시지" active={pathname.startsWith('/messages')} unread={unreadMessages} badgeLabel="안 읽은 메시지" />
                    <NavItem to="/explore" icon={<Compass className="size-4" />} label="Stack 탐색" active={pathname.startsWith('/explore')} />
                    {uid && <NavItem to="/saved" icon={<Bookmark className="size-4" />} label="저장한 글" active={pathname === '/saved'} />}
                    <NavItem to="/shop" icon={<ShoppingBag className="size-4" />} label="상점" active={pathname === '/shop'} />
                    <NavItem to="/events" icon={<PartyPopper className="size-4" />} label="이벤트" active={pathname === '/events'} />
                    {isAdmin && <NavItem to="/admin" icon={<ShieldCheck className="size-4" />} label="운영" active={pathname.startsWith('/admin')} />}
                  </motion.nav>
                  <MyStacks />
                  <MyFriends />
                </ScrollArea>
              </>
            )}
          </PanelSwap>

          <motion.div>
            <SidebarFooter />
          </motion.div>
        </div>
      </LayoutGroup>
    </SidebarModeContext.Provider>
  );
}

/**
 * 내 Stack 아래 '친구' 묶음: 친구(누르면 메시지) · 받은 요청 줄. 제목 옆 + 는 친구 화면으로.
 * 로그인했을 때만. 친구가 많으면 8명까지 보이고 '모두 보기'
 */
function MyFriends() {
  const signedIn = useAuth((s) => !!s.session);
  const { pathname } = useLocation();
  const friends = useFriends().data;
  if (!signedIn || !friends) return null;
  const list = friends.filter((f) => f.state === 'friend');
  const incoming = friends.filter((f) => f.state === 'incoming').length;
  const shown = list.slice(0, 8);
  const addButton = (
    <Tooltip label="친구" side="top">
      <Link to="/friends" aria-label="친구 화면" className="-mr-2 grid size-6 place-items-center rounded-md text-text-subtle transition-colors duration-150 hover:bg-surface-2 hover:text-text">
        <UserPlus className="size-3.5" />
      </Link>
    </Tooltip>
  );
  return (
    <motion.section aria-label="친구" className="mt-5" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={spring.smooth}>
      <NavSectionLabel action={addButton}>친구</NavSectionLabel>
      <ul className="flex flex-col gap-0.5">
        {/* 받은 요청이 있으면 맨 위에 */}
        <AnimatePresence initial={false}>
          {incoming > 0 && (
            <motion.li key="incoming" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
              {/* Stack · 친구 줄과 같은 틀 (h-9 · 24px 원형 자리) → 아이콘 · 글자 시작선이 맞음 */}
              <Link
                to="/friends"
                className={cn(
                  'group flex h-11 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition-colors duration-150 hover:bg-surface-2/70',
                  pathname === '/friends' ? 'bg-surface-2 text-text' : 'text-text',
                )}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                  <UserPlus className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate">받은 친구 요청</span>
                <CountBadge count={incoming} tone="muted" label="받은 요청" />
              </Link>
            </motion.li>
          )}
          {shown.map((f) => (
            <motion.li key={f.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
              <Link
                to={`/messages/${f.handle}`}
                className={cn(
                  'group flex h-11 items-center gap-3 rounded-lg px-3 text-[14px] transition-colors duration-150 hover:bg-surface-2/70',
                  pathname === `/messages/${f.handle}` ? 'bg-surface-2 text-text' : 'text-text-muted hover:text-text',
                )}
              >
                <UserAvatar userId={f.id} name={f.name} url={f.avatarUrl} className="size-7 shrink-0 text-[12px]" />
                <NameTag userId={f.id} name={f.name} className="min-w-0 flex-1" />
              </Link>
            </motion.li>
          ))}
        </AnimatePresence>
        {/* 친구가 없으면: 'Stack 만들기' 와 같은 모양의 한 줄 (사진 자리는 점선 원) → 검색에서 사람 찾기 */}
        {list.length === 0 && incoming === 0 && (
          <li>
            <button
              type="button"
              onClick={openSearch}
              className="group flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] text-text-subtle transition-colors duration-150 hover:bg-surface-2/70 hover:text-text"
            >
              <span className="relative grid size-7 shrink-0 place-items-center">
                <DashedBorder radius={14} dash={3} gap={2.5} className="text-border-strong transition-colors duration-150 group-hover:text-text-muted" />
                <UserPlus className="size-3.5" />
              </span>
              친구 찾기
            </button>
          </li>
        )}
        {list.length > shown.length && (
          <li>
            <Link to="/friends" className="flex h-10 items-center gap-1 rounded-lg px-3 text-[13px] text-text-subtle transition-colors hover:text-text">
              친구 {list.length}명 모두 보기
              <ChevronRight className="size-3.5" />
            </Link>
          </li>
        )}
      </ul>
    </motion.section>
  );
}

/** 목록 안의 'Stack 만들기' 줄 (다른 Stack 줄과 같은 높이 · 여백) */
function CreateStackRow() {
  return (
    <Link
      to="/new"
      className="group flex h-11 items-center gap-3 rounded-lg px-3 text-[14px] text-text-subtle transition-colors duration-150 hover:bg-surface-2/70 hover:text-text"
    >
      <span className="relative grid size-7 shrink-0 place-items-center">
        <DashedBorder radius={8} dash={3} gap={2.5} className="text-border-strong transition-colors duration-150 group-hover:text-text-muted" />
        <Plus className="size-3.5" />
      </span>
      Stack 만들기
    </Link>
  );
}

function MyStacks() {
  const { data: stacks, isPending } = useMyStacks();
  const signedIn = useAuth((s) => !!s.session);
  const state = isPending ? 'loading' : stacks && stacks.length > 0 ? 'list' : signedIn ? 'empty' : 'guest';
  const groups = groupStacks(stacks ?? []);

  const createButton = (
    // 안내는 위로 (오른쪽이면 사이드바 가장자리에 걸쳐 잘린 상자처럼 보임)
    <Tooltip label="Stack 만들기" side="top">
      <Link
        to="/new"
        aria-label="Stack 만들기"
        // 묶음 제목 줄의 안쪽 여백만큼 밖으로 → 오른쪽 끝이 아래 Stack 줄 끝과 맞음
        className="-mr-2 grid size-6 place-items-center rounded-md text-text-subtle transition-colors duration-150 hover:bg-surface-2 hover:text-text"
      >
        <Plus className="size-3.5" />
      </Link>
    </Tooltip>
  );

  return (
    <section aria-label="Stack" className="mt-5">
      <Swap id={state}>
        {state === 'list' ? (
          <div className="flex flex-col gap-4">
            <AnimatePresence initial={false}>
              {groups.map((g, gi) => (
                <motion.section
                  key={g.role}
                  aria-label={g.label}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                >
                  {/* Stack 만들기(+)는 맨 위 묶음 제목 옆에 */}
                  <NavSectionLabel action={gi === 0 ? createButton : undefined}>{g.label}</NavSectionLabel>
                  <ul className="flex flex-col gap-0.5">
                    <AnimatePresence initial={false}>
                      {g.stacks.map((s) => (
                        <motion.li
                          key={s.id}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={spring.smooth}
                        >
                          <StackLink stack={s} />
                        </motion.li>
                      ))}
                    </AnimatePresence>
                    {/* 새 Stack 만들기: 내 Stack 묶음(없으면 마지막 묶음) 맨 아래에 목록의 한 줄처럼. 로고 자리는 점선 네모 */}
                    {(g.role === 'owner' || (gi === groups.length - 1 && !groups.some((x) => x.role === 'owner'))) && (
                      <li>
                        <CreateStackRow />
                      </li>
                    )}
                  </ul>
                </motion.section>
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <div>
            <NavSectionLabel action={createButton}>Stack</NavSectionLabel>
            {state === 'loading' ? (
              <div className="flex flex-col gap-1.5 px-2 pt-1">
                {[70, 55, 80].map((w) => (
                  <div key={w} className="h-6 animate-pulse rounded-md bg-surface-2" style={{ width: `${w}%` }} />
                ))}
              </div>
            ) : (
              <div className="mx-1 mt-1 rounded-lg border border-dashed border-border-strong px-3 py-3 text-[13px] text-text-muted">
                {state === 'guest' ? '로그인하고 Stack 에 참여해 보세요.' : '아직 만들거나 가입한 Stack 이 없어요.'}
                <Link
                  to={state === 'guest' ? '/login' : '/new'}
                  className="mt-1.5 flex items-center gap-1 font-medium text-accent transition-colors hover:text-accent-hover"
                >
                  {state === 'guest' ? '로그인' : '첫 Stack 만들기'}
                  <ChevronRight className="size-3.5" />
                </Link>
              </div>
            )}
          </div>
        )}
      </Swap>
    </section>
  );
}

function StackLink({ stack: s }: { stack: StackSummary }) {
  const layoutId = useStackIconLayoutId(s.id);
  const qc = useQueryClient();
  const prefetch = () => prefetchBoards(qc, s.id);
  return (
    <Link
      to={`/s/${s.slug}`}
      onPointerEnter={prefetch}
      onPointerDown={prefetch}
      onFocus={prefetch}
      className={cn(
        'group flex h-11 items-center gap-3 rounded-lg px-3 text-[14px] transition-colors duration-150 hover:bg-surface-2/70',
        s.unread > 0 ? 'font-medium text-text' : 'text-text-muted hover:text-text',
      )}
    >
      {/* Stack 헤더의 아이콘과 layoutId 공유 → 들어가고 나올 때 아이콘이 날아가 붙는다 */}
      <motion.span
        layoutId={layoutId}
        layoutCrossfade={false}
        className="size-7 shrink-0 overflow-hidden text-[14px]"
        style={{ borderRadius: 7 }}
        transition={spring.smooth}
      >
        <StackAvatar name={s.name} icon={s.icon} />
      </motion.span>
      {/* 이름은 나타나고, 아이콘은 Stack 메뉴에서 날아와 앉음 */}
      <motion.span className="min-w-0 flex-1 truncate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: 0.05 }}>
        {s.name}
      </motion.span>
      <Pop show={!!s.deletionScheduledFor} className="grid shrink-0 place-items-center text-danger">
        <Clock3 className="size-3.5" aria-label="삭제 예정" />
      </Pop>
      <CountBadge count={s.mentions} tone="danger" label="나를 언급" />
      <CountBadge count={s.unread} tone="muted" label="새 글" />
    </Link>
  );
}
