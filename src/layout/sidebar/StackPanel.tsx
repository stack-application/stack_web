import { AnimatePresence, motion } from 'motion/react';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { Activity, ArrowLeft, Check, ChevronsDownUp, ChevronsUp, ChevronsUpDown, Crown, FileText, Flag, LogOut, MoreHorizontal, Settings, ShieldCheck, SquarePen, Users } from 'lucide-react';
import { ReportDialog } from '@/features/reports/ReportDialog';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useMatch, useNavigate } from 'react-router';
import { Collapse } from '@/components/ui/Collapse';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { Pop, Swap } from '@/components/ui/Swap';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { IconButton } from '@/components/ui/IconButton';
import { StackAvatar } from '@/components/StackAvatar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { useBoards } from '@/features/stacks/boards/api';
import { useStackParts } from '@/features/stacks/home/parts';
import { useMyStatus, useMyStatusRealtime } from '@/features/stacks/members/api';
import { JoinControls, LeaveStackDialog } from '@/features/stacks/members/JoinControls';
import { PromotionProgressDialog } from '@/features/stacks/members/PromotionProgress';
import { usePromotionRules } from '@/features/stacks/members/promotions';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { useStack, useStackCounts } from '@/features/stacks/queries';
import { useHomeEntry, useStackHomeRealtime } from '@/features/home/api';
import { SECTIONS, sectionPath } from '@/features/stacks/settings/sections';
import type { StackSummary } from '@/features/stacks/types';
import { BoardsWidget } from '@/features/widgets/boards/BoardsWidget';
import { firstPick, readBoardsConfig, specialOf, visibleBoards, visibleSpecials } from '@/features/widgets/boards/boardsConfig';
import { ButtonWidget } from '@/features/widgets/button/ButtonWidget';
import { useSignals, WidgetListContext } from '@/features/widgets/links';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { useDrawer, useLastAppPath, usePeek, useSidebar } from '@/stores/ui';
import { useSidebarMode } from './context';
import { NavItem, NavSectionLabel } from './NavItem';
import { FadeIn } from './PanelSwap';
import { useStackIconLayoutId } from './stackIconShare';

/** 지금 들어와 있는 Stack (없으면 null) */
export function useCurrentStack() {
  const slug = useMatch('/s/:stackSlug/*')?.params.stackSlug;
  const { data } = useStack(slug);
  return { slug, stack: data ?? null };
}

/**
 * 고른 게시판 ↔ 주소. 사이드바가 여러 벌(고정 · 잠깐 보기 · 서랍) 있어도 한 번만 움직이게 AppShell 에 하나만 둔다.
 * - 고르면(또는 검색하면) 첫 화면 주소로: 게시판은 ?board=주소, 기본 항목은 ?view=all|popular|mine|commented|home.
 *   처음 고르는 항목(홈 또는 전체 글)이면 붙이지 않음. 글 보기 · 글쓰기 화면에서 골라도 첫 화면으로.
 * - 주소가 바뀌면(링크로 들어옴 · 뒤로 가기) 그 게시판을 조용히 고름
 */
export function StackPickNavigator() {
  const { stack } = useCurrentStack();
  useStackHomeRealtime(stack?.id);
  return stack ? <PickSync key={stack.id} stack={stack} /> : null;
}

/** 첫 화면 주소에서 고른 항목 읽기 (게시판 주소 → id). 게시판을 아직 모르면 undefined, 못 찾으면 null */
export function pickFromSearch(search: string, boards: { id: string; slug: string }[] | undefined): string | null | undefined {
  const q = new URLSearchParams(search);
  const view = q.get('view');
  if (view) return specialOf(view) ? view : null;
  const board = q.get('board');
  if (!board) return '';
  if (!boards) return undefined;
  return boards.find((b) => b.slug === board)?.id ?? null;
}

function PickSync({ stack }: { stack: StackSummary }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const nav = `${stack.id}:boards`;
  const base = `/s/${stack.slug}`;
  const onList = pathname === base || pathname === `${base}/`;
  const home = useHomeEntry(stack.id);
  const parts = useStackParts(stack);
  const { data } = useBoards(stack.id);
  const boards = data?.boards;
  // 아무것도 안 붙은 주소의 항목: 홈이 있으면 홈, 없으면 전체 글(또는 첫 게시판)
  const fallback = home.exists ? 'home' : firstPick(readBoardsConfig(parts.nav.config), boards ?? []);
  const ready = home.ready && !!boards;

  const urlFor = (id: string) => {
    if (id === fallback) return base;
    if (specialOf(id)) return `${base}?view=${id}`;
    const b = boards?.find((x) => x.id === id);
    return b ? `${base}?board=${encodeURIComponent(b.slug)}` : base;
  };

  // 주소 → 고른 항목 (첫 화면에서만. 다른 화면에서 처음 들어오면 기본값만 맞춤)
  useEffect(() => {
    if (!ready) return;
    const s = useSignals.getState();
    if (!onList) {
      if (s.board[nav] === undefined) s.setBoardQuiet(nav, fallback);
      return;
    }
    const want = pickFromSearch(search, boards);
    if (want === undefined) return;
    // 없는 게시판 주소: 기본 주소로 바꿔 둠
    if (want === null) {
      navigate(base, { replace: true });
      return;
    }
    const id = want || fallback;
    if (s.board[nav] !== id) s.setBoardQuiet(nav, id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, onList, search, fallback]);

  // 고른 항목 → 주소 (사용자가 고르거나 검색할 때만)
  const seq = useSignals((s) => s.seq);
  const last = useRef(seq);
  useEffect(() => {
    if (last.current === seq) return;
    last.current = seq;
    // 설정 화면은 게시판 대신 설정 메뉴라 고를 일이 없음
    if (pathname.startsWith(`${base}/settings`)) return;
    const picked = useSignals.getState().board[nav];
    const to = picked ? urlFor(picked) : base;
    if (to !== pathname + search) navigate(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  return null;
}

/** Stack 안에서 보이는 설정 메뉴 (권한대로) */
function useSettingsSections(stack: StackSummary) {
  const my = useMyStatus(stack.id).data;
  return my ? SECTIONS.filter((s) => (s.ownerOnly ? my.role === 'owner' : s.need.some((p) => my.permissions.includes(p)))) : [];
}

function useOnSettings(slug: string) {
  const { pathname } = useLocation();
  return pathname === `/s/${slug}/settings` || pathname.startsWith(`/s/${slug}/settings/`);
}
const currentSection = (pathname: string, slug: string) => pathname.slice(`/s/${slug}/settings`.length).replace(/^\//, '') || 'general';

/**
 * 사이드바 (펼친 모양) — Stack 안: 이름표(나가기 · 로고 · 설정) · 가입 · 글쓰기 · 게시판
 * (설정 화면에서는 게시판 대신 설정 메뉴)
 */
export function StackPanel({ stack }: { stack: StackSummary }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const back = useLastAppPath((s) => s.path);
  const status = useMyStatus(stack.id);
  useMyStatusRealtime(stack.id);
  const canManage = (status.data?.permissions.length ?? 0) > 0;
  const onSettings = useOnSettings(stack.slug);
  const sections = useSettingsSections(stack);
  const parts = useStackParts(stack);
  const layoutId = useStackIconLayoutId(stack.id);
  const counts = useStackCounts(stack.id).data;
  const [reporting, setReporting] = useState(false);
  const [more, setMore] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [ranks, setRanks] = useState(false);
  // 등업 규칙이 있으면 멤버에게 '등업 조건'
  const hasRules = (usePromotionRules(stack.id).data ?? []).length > 0;
  const moreRef = useRef<HTMLButtonElement>(null);
  useCloseOnPick(parts.nav.id);
  const uid = useUserId();
  const showJoin = !stack.deletionScheduledFor && (!uid || (!!status.data && !status.data.role));
  // 간략히 보기: 배너 · 소개 · 숫자 · 큰 글쓰기 버튼을 접고 로고 · 이름 한 줄 (+ 글쓰기 아이콘)
  const compact = useSidebar((s) => s.compactHeader);
  const { data: boardData } = useBoards(stack.id);
  const pickedBoard = useSignals((s) => s.board[parts.nav.id]);
  const writeTo = `/s/${stack.slug}/write${(boardData?.boards ?? []).some((b) => b.id === pickedBoard) ? `?board=${pickedBoard}` : ''}`;
  // 처음 그려진 뒤인지 (설정 ↔ 첫 화면 전환에서만 접고 펼침)
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);

  return (
    <WidgetListContext.Provider value={parts.list}>
      <div className="flex min-h-0 flex-1 flex-col">
        {/* 맨 위 줄: 나가기 · (신고 · 설정) */}
        <div className="-mt-1.5 flex items-center gap-0.5 px-3">
          <FadeIn className="shrink-0">
            <Tooltip label="나가기" side="bottom">
              <IconButton aria-label="Stack 나가기" onClick={() => navigate(back)} className="size-7 shrink-0 text-text-subtle">
                <ArrowLeft className="size-4" />
              </IconButton>
            </Tooltip>
          </FadeIn>
          <span className="flex-1" />
          {/* 더 보기: 로그인했고 이 Stack 주인이 아니면 — 신고 · (멤버) 탈퇴 */}
          {!!uid && status.data && status.data.role !== 'owner' && (
            <FadeIn className="shrink-0" delay={0.05}>
              <Tooltip label="더 보기" side="bottom">
                <IconButton
                  ref={moreRef}
                  aria-label="Stack 더 보기"
                  aria-haspopup="menu"
                  aria-expanded={more}
                  onClick={() => setMore((v) => !v)}
                  className="size-7 shrink-0 text-text-subtle"
                >
                  <MoreHorizontal className="size-4" />
                </IconButton>
              </Tooltip>
              <Menu open={more} onClose={() => setMore(false)} anchor={moreRef} placement="bottom-end" width={200} label="Stack 메뉴">
                <MenuItem
                  icon={<Flag className="size-4" />}
                  onSelect={() => {
                    setMore(false);
                    setReporting(true);
                  }}
                >
                  Stack 신고
                </MenuItem>
                {status.data.role === 'member' && hasRules && (
                  <MenuItem
                    icon={<ChevronsUp className="size-4" />}
                    onSelect={() => {
                      setMore(false);
                      setRanks(true);
                    }}
                  >
                    등업 조건
                  </MenuItem>
                )}
                {!!status.data.role && (
                  <MenuItem
                    icon={<LogOut className="size-4" />}
                    danger
                    onSelect={() => {
                      setMore(false);
                      setLeaving(true);
                    }}
                  >
                    Stack 탈퇴하기
                  </MenuItem>
                )}
              </Menu>
              <ReportDialog open={reporting} onClose={() => setReporting(false)} type="stack" target={stack.id} />
              <LeaveStackDialog stack={stack} open={leaving} onClose={() => setLeaving(false)} />
              <PromotionProgressDialog stackId={stack.id} open={ranks} onClose={() => setRanks(false)} />
            </FadeIn>
          )}
          <FadeIn className="shrink-0" delay={0.05}>
            <Tooltip label={compact ? '자세히 보기' : '간략히 보기'} side="bottom">
              <IconButton
                aria-label={compact ? '이름표 자세히 보기' : '이름표 간략히 보기'}
                aria-pressed={compact}
                onClick={() => useSidebar.getState().setCompactHeader(!compact)}
                className="size-7 shrink-0 text-text-subtle"
              >
                <Swap id={compact ? 'open' : 'close'} className="grid">
                  {compact ? <ChevronsUpDown className="size-4" /> : <ChevronsDownUp className="size-4" />}
                </Swap>
              </IconButton>
            </Tooltip>
          </FadeIn>
          {canManage && (
            <FadeIn className="shrink-0" delay={0.05}>
              <Tooltip label={onSettings ? 'Stack 으로 돌아가기' : 'Stack 설정'} side="bottom">
                <IconButton
                  aria-label={onSettings ? 'Stack 첫 화면으로' : 'Stack 설정'}
                  aria-pressed={onSettings}
                  onClick={() => navigate(onSettings ? `/s/${stack.slug}` : `/s/${stack.slug}/settings`)}
                  className={cn('size-7 shrink-0', onSettings ? 'bg-surface-2 text-text' : 'text-text-subtle')}
                >
                  <motion.span className="grid" animate={{ rotate: onSettings ? 90 : 0 }} transition={spring.smooth}>
                    <Settings className="size-4" />
                  </motion.span>
                </IconButton>
              </Tooltip>
            </FadeIn>
          )}
        </div>

        {/* 이름표: 로고 · 이름 · 내 역할 · 소개 · 숫자 (아이콘은 목록에서 날아와 앉고, 나머지는 떠오르며) */}
        <div className="relative">
        <Link to={`/s/${stack.slug}`} className="mx-3 mt-1 flex flex-col gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-surface-2/60">
          {/* 배너 (있을 때만, GIF 도). 생기거나 없어지면 접히며, 바뀌면 겹쳐 바뀜 */}
          <AnimatePresence initial={false}>
            {stack.bannerUrl && !compact && (
              <Collapse
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={spring.smooth}
                // 접혀 있는 동안 아래 줄과의 간격(gap)이 남지 않게: 간격만큼 당기고 안쪽 아래 여백으로 채움
                className="-mb-2.5"
              >
                <span className="block pb-2.5">
                  <span className="relative block overflow-hidden rounded-lg bg-surface-2" style={{ aspectRatio: '3 / 1' }}>
                    <Swap id={stack.bannerUrl} className="absolute inset-0">
                      <img src={stack.bannerUrl} alt="" draggable={false} className="m-0 size-full max-w-none rounded-none object-cover" />
                    </Swap>
                  </span>
                </span>
              </Collapse>
            )}
          </AnimatePresence>
          <span className="flex min-w-0 items-center gap-3">
            <motion.span
              layoutId={layoutId}
              layoutCrossfade={false}
              className={cn('shrink-0 overflow-hidden', compact ? 'size-8 text-[14px]' : 'size-11 text-[18px]')}
              style={{ borderRadius: compact ? 9 : 12 }}
              transition={spring.smooth}
            >
              <StackAvatar name={stack.name} icon={stack.icon} />
            </motion.span>
            <motion.span
              className={cn('flex min-w-0 flex-col gap-1', compact && 'pr-10')}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...spring.smooth, delay: 0.05 }}
            >
              <span className="truncate text-[15px] leading-tight font-bold tracking-tight">{stack.name}</span>
              {/* 내 역할 (멤버일 때만). 로그인했으면 자리를 미리 잡아 둠 (불러오는 동안 이름이 움직이지 않게) */}
              {!!uid && !compact && (status.isPending || !!status.data?.role) && (
                <span className="flex h-[18px] items-center">
                  <Pop show={!!status.data?.role} className="inline-flex">
                    <span
                      className={cn(
                        'inline-flex h-[18px] items-center gap-1 rounded-md px-1.5 text-[11px] font-medium',
                        status.data?.role === 'member' ? 'bg-surface-2 text-text-muted' : 'bg-accent-soft text-accent',
                      )}
                    >
                      {status.data?.role === 'owner' ? (
                        <Crown className="size-3" />
                      ) : status.data?.role === 'admin' ? (
                        <ShieldCheck className="size-3" />
                      ) : (
                        <Check className="size-3" />
                      )}
                      {status.data?.role === 'owner' ? '주인' : status.data?.role === 'admin' ? '운영진' : '가입함'}
                    </span>
                  </Pop>
                </span>
              )}
            </motion.span>
          </span>
          {/* 소개 · 숫자: 간략히 보기면 접힘 (접혀 있는 동안 위 간격이 남지 않게 간격만큼 당기고 안쪽 위 여백으로 채움) */}
          <AnimatePresence initial={false}>
            {!compact && (
              <Collapse
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={spring.smooth}
                className="-mt-2.5"
              >
                <span className="flex flex-col gap-2.5 pt-2.5">
              {stack.description && (
                <FadeIn delay={0.07}>
                  <span className="line-clamp-2 text-[12px] leading-relaxed text-text-muted">{stack.description}</span>
                </FadeIn>
              )}
              {/* 숫자 (실시간). 줄 높이는 미리 잡아 둠 */}
              <span className="flex h-4 min-w-0 flex-wrap items-center gap-x-3 overflow-hidden text-[11px] text-text-subtle tabular-nums">
                <Pop show={counts !== undefined} className="inline-flex shrink-0 items-center gap-1">
                  <Users className="size-3" />
                  <span>
                    멤버 <AnimatedNumber value={counts?.members ?? 0} />
                  </span>
                </Pop>
                <Pop show={counts !== undefined} className="inline-flex shrink-0 items-center gap-1">
                  <FileText className="size-3" />
                  <span>
                    글 <AnimatedNumber value={counts?.posts ?? 0} />
                  </span>
                </Pop>
                <Pop show={!!counts?.lastPostAt} className="inline-flex min-w-0 items-center gap-1">
                  <Activity className="size-3 shrink-0" />
                  <span className="truncate">새 글 {counts?.lastPostAt ? formatPostDate(counts.lastPostAt, 'relative') : ''}</span>
                </Pop>
              </span>
                </span>
              </Collapse>
            )}
          </AnimatePresence>
        </Link>
        {/* 간략히 보기: 글쓰기는 이름 줄 오른쪽 아이콘으로 (멤버일 때) */}
        <Pop show={compact && !onSettings && !!status.data?.role} className="absolute top-1/2 right-4 mt-0.5 -translate-y-1/2">
          <Tooltip label="글쓰기" side="bottom">
            {/* 아이콘 버튼의 기본 글자색 · 올렸을 때 색을 쓰지 않고 강조색 위 진한 아이콘으로 (흐려 보이지 않게) */}
            <motion.button
              type="button"
              aria-label="글쓰기"
              onClick={() => navigate(writeTo)}
              whileTap={{ scale: 0.92 }}
              transition={spring.snappy}
              className="grid size-7 place-items-center rounded-lg bg-accent text-on-accent transition-colors hover:bg-accent-hover"
            >
              <SquarePen className="size-3.5" strokeWidth={2.25} />
            </motion.button>
          </Tooltip>
        </Pop>
        </div>

        {/* 첫 화면: 가입 · 글쓰기 (설정으로 가면 접히며 사라짐) */}
        {/* AnimatePresence initial={false} 는 안쪽 FadeIn 까지 막으므로: 처음엔 Collapse 만 멈춰 두고 안쪽은 떠오르게 */}
        <AnimatePresence>
          {!onSettings && (showJoin || !compact) && (
            <Collapse
              initial={mounted.current ? { opacity: 0, height: 0 } : false}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={spring.smooth}
            >
              <FadeIn className="flex flex-col gap-2.5 px-3 pt-3 pb-4" delay={0.06}>
                {/* 가입 · 로그인: 멤버가 아닌 게 확인됐을 때만 (불러오는 동안 자리를 잡았다 사라지며 벌어지지 않게) */}
                <AnimatePresence initial={false}>
                  {showJoin && (
                    <Collapse
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={spring.smooth}
                    >
                      <JoinControls stack={stack} block />
                    </Collapse>
                  )}
                </AnimatePresence>
                {/* 큰 글쓰기 버튼: 간략히 보기면 접힘 (이름 줄의 아이콘으로) */}
                <AnimatePresence initial={false}>
                  {!compact && (
                    <Collapse
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={spring.smooth}
                      className="-mt-2"
                    >
                      <div className="h-11 pt-2">
                        <ButtonWidget widget={parts.write} />
                      </div>
                    </Collapse>
                  )}
                </AnimatePresence>
              </FadeIn>
            </Collapse>
          )}
        </AnimatePresence>

        <ScrollArea outerClassName="flex-1" className="px-3 pt-2 pb-6">
          {/* 게시판 ↔ 설정 메뉴: 흐려졌다 나타나며 바뀜 */}
          {/* 위 여백은 고정 (바뀌는 동안 따로 움직이면 덜컹거림). 설정 메뉴를 끌어올리는 음수 여백은 flow-root 안에 가둬서,
              빠지는 메뉴가 제자리에 고정될 때 여백이 풀리며 툭 튀지 않게 */}
          <Swap id={onSettings ? 'settings' : 'boards'} appear>
            {onSettings ? (
              <div className="flow-root">
                <nav aria-label="Stack 설정 메뉴" className="mt-1 flex flex-col">
                  {[...new Set(sections.map((s) => s.group))].map((g) => (
                    <div key={g} className="flex flex-col gap-0.5">
                      <NavSectionLabel>{g}</NavSectionLabel>
                      {sections
                        .filter((s) => s.group === g)
                        .map((s) => (
                          <NavItem
                            key={s.id}
                            to={sectionPath(stack.slug, s.id)}
                            icon={<s.icon className={cn('size-4', s.danger && 'text-danger')} />}
                            label={s.label}
                            active={currentSection(pathname, stack.slug) === s.id}
                          />
                        ))}
                    </div>
                  ))}
                </nav>
              </div>
            ) : (
              <FadeIn delay={0.09}>
                <BoardsWidget widget={parts.nav} />
              </FadeIn>
            )}
          </Swap>
        </ScrollArea>
      </div>
    </WidgetListContext.Provider>
  );
}

/** 휴대폰 서랍 · 태블릿 띄워 보기에서는 게시판을 고르면 닫힘 (주소가 바뀌지 않아서) */
function useCloseOnPick(navId: string) {
  const mode = useSidebarMode();
  const picked = useSignals((s) => s.board[navId]);
  const first = useRef(picked);
  useEffect(() => {
    if (first.current === picked) return;
    first.current = picked;
    if (mode === 'drawer') useDrawer.getState().setOpen(false);
    if (mode === 'flyout' || mode === 'peek') usePeek.getState().hide();
  }, [picked, mode]);
}

/** 사이드바 (얇은 모양) — 같은 내용을 아이콘으로 */
export function StackSlimPanel({ stack }: { stack: StackSummary }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const back = useLastAppPath((s) => s.path);
  const status = useMyStatus(stack.id);
  const canManage = (status.data?.permissions.length ?? 0) > 0;
  const onSettings = useOnSettings(stack.slug);
  const sections = useSettingsSections(stack);
  const parts = useStackParts(stack);
  const layoutId = useStackIconLayoutId(stack.id);
  const { data } = useBoards(stack.id);
  const navConfig = readBoardsConfig(parts.nav.config);
  const boards = visibleBoards(navConfig, data?.boards ?? []);
  // 펼친 사이드바와 같은 순서: 그룹 없는 게시판 → 그룹별 (그룹 사이 구분선)
  const groups = (data?.groups ?? []).filter((g) => boards.some((b) => b.groupId === g.id));
  const ungrouped = boards.filter((b) => !b.groupId || !groups.some((g) => g.id === b.groupId));
  const boardButton = (b: (typeof boards)[number]) => (
    <SlimButton key={b.id} label={b.name} active={picked === b.id} onClick={() => pick(b.id)}>
      <NamedIcon name={b.icon} className="size-[18px]" />
    </SlimButton>
  );
  const home = useHomeEntry(stack.id);
  const picked = useSignals((s) => s.board[parts.nav.id]) ?? firstPick(navConfig, data?.boards ?? []);
  const pick = (id: string) => useSignals.getState().setBoard(parts.nav.id, id);
  const uid = useUserId();

  return (
    <div className="flex w-full flex-col items-center gap-1">
      <SlimButton label="나가기" onClick={() => navigate(back)}>
        <ArrowLeft className="size-[18px]" />
      </SlimButton>
      <Tooltip label={stack.name}>
        <Link to={`/s/${stack.slug}`} aria-label={stack.name} className="grid size-10 place-items-center rounded-lg transition-colors hover:bg-surface-2">
          <motion.span
            layoutId={layoutId}
            layoutCrossfade={false}
            className="size-7 overflow-hidden text-sm"
            style={{ borderRadius: 7 }}
            transition={spring.smooth}
          >
            <StackAvatar name={stack.name} icon={stack.icon} />
          </motion.span>
        </Link>
      </Tooltip>
      {canManage && (
        <SlimButton
          label={onSettings ? 'Stack 으로 돌아가기' : 'Stack 설정'}
          active={onSettings}
          onClick={() => navigate(onSettings ? `/s/${stack.slug}` : `/s/${stack.slug}/settings`)}
        >
          <Settings className="size-[18px]" />
        </SlimButton>
      )}
      <div className="my-2 h-px w-7 shrink-0 bg-border" />
      <Swap id={onSettings ? 'settings' : 'boards'} appear className="w-full">
        <div className="flex w-full flex-col items-center gap-1">
          {onSettings ? (
            sections.map((s) => (
              <SlimButton
                key={s.id}
                label={s.label}
                active={currentSection(pathname, stack.slug) === s.id}
                onClick={() => navigate(sectionPath(stack.slug, s.id), { replace: true })}
              >
                <s.icon className={cn('size-[18px]', s.danger && 'text-danger')} />
              </SlimButton>
            ))
          ) : (
            <>
              <SlimButton
                label={!uid ? '로그인하면 글을 쓸 수 있어요' : !status.data?.role ? '멤버만 글을 쓸 수 있어요' : '글쓰기'}
                disabled={!status.data?.role}
                onClick={() => navigate(`/s/${stack.slug}/write${boards.some((b) => b.id === picked) ? `?board=${picked}` : ''}`)}
              >
                <SquarePen className="size-[18px]" />
              </SlimButton>
              <div className="my-1 h-px w-5 shrink-0 bg-border" />
              {visibleSpecials(navConfig, !!uid, home.show).map((x) => (
                <SlimButton key={x.id} label={x.label} active={picked === x.id} onClick={() => pick(x.id)}>
                  <x.icon className="size-[18px]" />
                </SlimButton>
              ))}
              {ungrouped.length > 0 && visibleSpecials(navConfig, !!uid, home.show).length > 0 && <div className="my-1 h-px w-5 shrink-0 bg-border" />}
              {ungrouped.map(boardButton)}
              {groups.map((g) => (
                <div key={g.id} role="group" aria-label={g.name} className="flex flex-col items-center gap-1">
                  <div className="my-1 h-px w-5 shrink-0 bg-border" />
                  {boards.filter((b) => b.groupId === g.id).map(boardButton)}
                </div>
              ))}
            </>
          )}
        </div>
      </Swap>
    </div>
  );
}

function SlimButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'group relative grid size-10 place-items-center rounded-lg transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45',
          active ? 'text-text' : 'text-text-subtle enabled:hover:text-text',
        )}
      >
        {active ? (
          <motion.span layoutId="nav-active" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />
        ) : (
          <span className="absolute inset-0 z-0 rounded-lg bg-surface-2 opacity-0 transition-opacity duration-150 group-enabled:group-hover:opacity-60" />
        )}
        <span className="relative z-10">{children}</span>
      </button>
    </Tooltip>
  );
}
