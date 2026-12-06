import { ChevronLeft, ChevronRight, Eye, FileText, Heart, ImageIcon, Lock, Megaphone, MessageSquare, PenSquare, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { pinsNotices, useNotices, usePosts, usePostsRealtime, type PostListItem } from '@/features/posts/api';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { findPrefix, PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { Collapse } from '@/components/ui/Collapse';
import { LoadMore } from '@/components/ui/LoadMore';
import { Pop, Swap } from '@/components/ui/Swap';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { useBoards, useBoardsRealtime, useCanWriteBoard, type Board, type Prefix } from '@/features/stacks/boards/api';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { firstPick, readBoardsConfig, specialOf, SPECIALS, type Special } from '../boards/boardsConfig';
import { useLinkedSource, useSignals, useWidgetList } from '../links';
import type { WidgetRow } from '../types';
import { compact, formatPostDate, readPostsConfig, type PostItem, type PostsConfig } from './postsConfig';

/** 기본 항목별 빈 상태 (제목 · 설명) */
const EMPTY: Record<Special['id'], [string, string]> = {
  home: ['아직 글이 없어요', ''],
  all: ['아직 글이 없어요', '첫 글을 기다리고 있어요.'],
  popular: ['아직 인기 글이 없어요', '좋아요를 많이 받은 글이 여기에 모여요.'],
  mine: ['아직 쓴 글이 없어요', '이 Stack 에 쓴 글이 여기에 모여요.'],
  commented: ['아직 댓글을 단 글이 없어요', '댓글을 단 글이 여기에 모여요.'],
};

const PAD: Record<PostsConfig['density'], string> = { compact: 'py-1.5', normal: 'py-2.5', relaxed: 'py-3.5' };

/**
 * 글 목록: 게시판 하나 · 모든 게시판 · 연결된 게시판 목록 위젯이 고른 게시판.
 * 글 기능 전이라 지금은 빈 상태. 페이지 넘기기는 위젯 바닥에 붙어 있음 (위젯을 늘려도).
 */
export function PostsWidget({ widget, measureRef }: { widget: WidgetRow; measureRef?: Ref<HTMLDivElement> }) {
  const c = readPostsConfig(widget.config);
  const { data } = useBoards(widget.stack_id);
  useBoardsRealtime(widget.stack_id);
  const widgets = useWidgetList();
  const source = c.source === 'link' ? widgets.find((w) => w.id === c.inBoard && w.type === 'boards') : undefined;
  const signal = useSignals((s) => (source ? s.board[source.id] : undefined));
  // 연결된 검색창의 검색어
  const querySource = useLinkedSource(widget, 'inQuery', 'query');
  const query = useSignals((s) => (querySource ? (s.query[querySource.id] ?? '') : ''));
  const setQuery = (v: string) => querySource && useSignals.getState().setQuery(querySource.id, v);
  const boards = data?.boards ?? [];

  // 보여 줄 게시판: 'all' · 게시판 id · null(아직 안 정함)
  const target = c.source === 'all' ? 'all' : c.source === 'board' ? c.boardId : source ? (signal ?? firstPick(readBoardsConfig(source.config), boards)) : null;
  // 기본 항목(전체 글 · 인기 글 · 내가 쓴 글 · 댓글 단 글)이거나 게시판
  const special = specialOf(target);
  // 다른 게시판(메뉴)으로 가면 검색어는 풀림 (검색은 그 게시판 안에서)
  const lastTarget = useRef(target);
  useEffect(() => {
    if (lastTarget.current === target) return;
    lastTarget.current = target;
    if (querySource && useSignals.getState().query[querySource.id]) useSignals.getState().setQuery(querySource.id, '');
  }, [target, querySource]);
  const board = target && !special ? boards.find((b) => b.id === target) : undefined;
  const state = !data ? 'loading' : target === null ? 'unset' : !special && !board ? 'hidden' : 'ok';
  // 말머리 거르기: 게시판마다 따로 (다른 게시판으로 가면 풀림 · 지워진 말머리면 풀림)
  const prefixes = (board?.prefixes ?? []).filter((x) => x.name.trim());
  const [picked, setPicked] = useState<{ board: string; id: string } | null>(null);
  const prefix = picked && board && picked.board === board.id && prefixes.some((x) => x.id === picked.id) ? picked.id : null;
  const pickPrefix = (id: string | null) => setPicked(id && board ? { board: board.id, id } : null);
  // 글: 보여 줄 수 있을 때만 서버에서 (내려가면 이어서)
  usePostsRealtime(widget.stack_id);
  const list = usePosts(widget.stack_id, state === 'ok' ? target : null, query, prefix);
  // 공지: 게시판 · 전체 글에서 맨 위에 고정 (일반 목록에서는 빠짐)
  const noticeList = useNotices(widget.stack_id, state === 'ok' && pinsNotices(target) ? target : null);
  const toItem = (p: PostListItem): PostItem => ({
    id: p.id,
    number: p.number,
    prefix: findPrefix(boards, p.boardId, p.prefixId),
    title: p.title,
    excerpt: p.excerpt,
    thumbUrl: p.thumbUrl,
    author: p.author.displayName,
    authorId: p.author.id,
    authorAvatar: p.author.avatarUrl,
    createdAt: p.createdAt,
    views: p.views,
    likes: p.likes,
    comments: p.comments,
    notice: p.notice,
    hasImage: p.hasImage,
  });
  const posts = (list.data?.pages.flat() ?? []).map(toItem);
  const notices = (noticeList.data ?? []).map(toItem);
  const more = () => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage();
  const pager = state === 'ok' && posts.length > 0 && (c.paging === 'pages' || c.paging === 'more');
  const pad = c.surface === 'card' ? 'clamp(12px,1.6cqw,20px)' : '4px';

  // fill: 화면에 보이는 쪽은 남은 높이를 채움 / 높이 재기용(보이지 않는 복사본)은 내용 그대로
  const content = (fill: boolean) =>
    state === 'loading' ? (
      <div className="h-40" aria-busy />
    ) : state === 'unset' ? (
      <Notice fill={fill} icon={<FileText className="size-4" />} title="아직 글이 없어요" />
    ) : state === 'hidden' ? (
      <Notice fill={fill} icon={<Lock className="size-4" />} title="게시판을 볼 수 없어요">
        없는 게시판이거나, 읽을 수 있는 사람이 정해진 게시판이에요.
      </Notice>
    ) : (
      <Body
        c={c}
        board={board}
        special={special ?? SPECIALS[0]!}
        posts={posts}
        loading={list.isPending}
        onMore={more}
        fill={fill}
        query={query}
        onQuery={querySource ? setQuery : undefined}
        prefixes={prefixes}
        prefix={prefix}
        onPrefix={pickPrefix}
        notices={notices}
      />
    );
  const padStyle = c.surface === 'card' ? { padding: pad } : { paddingBlock: pad };

  return (
    <div
      className={cn('@container relative size-full overflow-hidden', c.surface === 'card' && 'border border-border bg-surface')}
      style={{ borderRadius: c.surface === 'card' ? c.radius : undefined }}
    >
      {/* 높이 재기: 놓인 칸이 이보다 작아지지 않게 (화면에는 안 보임) */}
      <div ref={measureRef} aria-hidden inert className="pointer-events-none invisible absolute inset-x-0 top-0" style={padStyle}>
        {content(false)}
        {pager && <div className={cn('mt-3', c.paging === 'more' ? 'h-9' : 'h-8')} />}
      </div>
      <div className="flex size-full flex-col" style={padStyle}>
        <Swap id={`${state}:${target ?? ''}`} fill>
          {content(true)}
        </Swap>
        {/* 페이지 넘기기는 늘 바닥에 */}
        <AnimatePresence>
          {pager && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={spring.smooth} className="mt-auto pt-3">
              <Paging c={c} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * 글 목록 머리의 검색: 아이콘 버튼 → 누르면 입력 칸이 옆으로 펼쳐짐.
 * 치는 동안 잠깐 쉬었다가(Enter 면 바로) 보냄. 비운 채로 칸을 떠나거나 Esc · ✕ 면 접힘
 */
function HeaderSearch({ query, onQuery, label }: { query: string; onQuery: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(!!query);
  const [text, setText] = useState(query);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  // 밖에서 바뀌면(게시판을 옮겨 풀림 등) 따라감
  useEffect(() => {
    setText(query);
    if (query) setOpen(true);
    // 검색어가 풀렸는데 치고 있는 중이 아니면 접음
    else if (document.activeElement !== input.current) setOpen(false);
  }, [query]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // 버튼으로 직접 열었을 때만 커서를 둠 (검색어가 남아 있어 열린 채로 그려질 때는 그대로)
  const wantFocus = useRef(false);
  useEffect(() => {
    if (open && wantFocus.current) {
      wantFocus.current = false;
      input.current?.focus();
    }
  }, [open]);
  const send = (v: string) => {
    window.clearTimeout(timer.current);
    if (v.trim() !== query) onQuery(v.trim());
  };
  const close = () => {
    setText('');
    send('');
    setOpen(false);
  };

  return (
    <div className="flex shrink-0 items-center">
      <AnimatePresence initial={false} mode="popLayout">
        {open ? (
          <motion.form
            key="field"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 'auto', opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={spring.smooth}
            className="overflow-hidden"
          >
            <div className="flex h-8 w-[min(240px,46cqw)] items-center gap-1.5 rounded-lg border border-border-strong bg-bg pr-1 pl-2.5 transition-colors focus-within:border-accent">
              <Search className="size-3.5 shrink-0 text-text-subtle" />
              <input
                ref={input}
                value={text}
                maxLength={100}
                aria-label={`${label} 안에서 찾기`}
                placeholder={`${label}에서 찾기`}
                onChange={(e) => {
                  const v = e.target.value;
                  setText(v);
                  window.clearTimeout(timer.current);
                  timer.current = window.setTimeout(() => send(v), 300);
                }}
                onKeyDown={(e) => e.key === 'Escape' && close()}
                onBlur={() => !text.trim() && close()}
                className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none placeholder:text-text-subtle"
              />
              <button
                type="button"
                aria-label="검색 닫기"
                onMouseDown={(e) => e.preventDefault()}
                onClick={close}
                className="grid size-6 shrink-0 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </motion.form>
        ) : (
          <motion.button
            key="button"
            type="button"
            aria-label={`${label} 안에서 찾기`}
            onClick={() => {
              wantFocus.current = true;
              setOpen(true);
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={spring.snappy}
            className="grid size-8 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <Search className="size-4" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function Body({
  c,
  board,
  special,
  posts,
  loading,
  onMore,
  fill,
  query,
  onQuery,
  prefixes,
  prefix,
  onPrefix,
  notices,
}: {
  c: PostsConfig;
  board: Board | undefined;
  /** 게시판이 아닐 때의 기본 항목 */
  special: Special;
  posts: PostItem[];
  loading: boolean;
  onMore: () => void;
  fill: boolean;
  query: string;
  /** 검색어 보내기 (검색이 연결된 목록에서만 — 머리에 검색 버튼) */
  onQuery?: (v: string) => void;
  /** 이 게시판의 말머리 (있으면 거르기 줄) */
  prefixes: Prefix[];
  prefix: string | null;
  onPrefix: (id: string | null) => void;
  /** 맨 위에 고정할 공지 */
  notices: PostItem[];
}) {
  const canWrite = useCanWriteBoard(board?.id).data;
  const { stackSlug } = useParams();
  const navigate = useNavigate();
  const open = (id: string) => navigate(`/s/${stackSlug}/p/${id}`);
  // 말머리 칸은 말머리가 있는 글이 있을 때만 (빈 칸으로 자리만 차지하지 않게)
  const cv = { ...c, colPrefix: c.colPrefix && posts.some((p) => !!p.prefix) };
  // 보기 형태: 게시판 설정(목록 · 갤러리 · 피드)을 따름. 전체 글 등 기본 항목은 부품 설정 그대로
  const view = board?.layout === 'gallery' ? 'gallery' : board?.layout === 'feed' ? 'feed' : c.view;
  const pinned = !query && !prefix ? notices : [];

  return (
    <div className={cn('flex flex-col', fill && 'flex-1')}>
      {c.showHeader && (
        <div className="flex items-center gap-2.5 pb-3">
          <span className="grid shrink-0 place-items-center text-text-muted">
            {board ? <NamedIcon name={board.icon} className="size-[18px]" /> : <special.icon className="size-[18px]" />}
          </span>
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <p className="shrink-0 truncate text-[16px] leading-snug font-semibold tracking-tight">{board?.name ?? special.label}</p>
            {c.showDesc && (board ? board.description : special.desc) && (
              <p className="min-w-0 truncate text-[13px] text-text-subtle">{board ? board.description : special.desc}</p>
            )}
          </div>
          {/* 이 게시판(메뉴) 안에서 찾기: 버튼을 누르면 칸이 펼쳐짐 */}
          {onQuery && <HeaderSearch query={query} onQuery={onQuery} label={board?.name ?? special.label} />}
          {/* 글쓰기: 내가 쓸 수 있는 게시판에서만 (누르면 그 게시판이 골라진 채로). 전체 · 인기 글 등 기본 항목에는 없음 */}
          <Pop show={c.showWrite && !!board && !!canWrite} className="shrink-0">
            <Link
              to={`/s/${stackSlug}/write${board ? `?board=${board.id}` : ''}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-medium text-on-accent transition-colors hover:bg-accent-hover"
            >
              <PenSquare className="size-3.5" />
              글쓰기
            </Link>
          </Pop>
        </div>
      )}

      {/* 말머리 거르기: 말머리가 있는 게시판에서만 */}
      <AnimatePresence initial={false}>
        {prefixes.length > 0 && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <PrefixFilter prefixes={prefixes} value={prefix} onChange={onPrefix} />
          </Collapse>
        )}
      </AnimatePresence>

      {/* 공지: 맨 위에 고정 (검색 · 말머리로 거를 때는 숨기고 결과에 섞여 나옴) */}
      <AnimatePresence initial={false}>
        {pinned.length > 0 && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            {/* 게시판 보기 형태를 따름 (표는 머리 줄이 두 번 나오지 않게 공지 줄 상자로) */}
            {view === 'table' || !(view === 'gallery' || view === 'feed' || view === 'cards' || view === 'list') ? (
              <Pinned c={c} posts={pinned} open={open} />
            ) : (
              <div className={view === 'gallery' ? 'pb-5' : 'pb-3'}>
                <PostView view={view} c={cv} posts={pinned} open={open} />
              </div>
            )}
          </Collapse>
        )}
      </AnimatePresence>

      <Swap id={`${query}:${prefix ?? ''}:${view}:${loading ? 'loading' : posts.length ? 'list' : 'empty'}`} fill={fill}>
        {loading ? (
          <div className="h-40" aria-busy />
        ) : posts.length === 0 && pinned.length > 0 ? (
          <div />
        ) : posts.length === 0 ? (
          query ? (
            <Notice fill={fill} icon={<Search className="size-4" />} title={`‘${query}’ 검색 결과가 없어요`}>
              다른 검색어로 찾아 보세요.
            </Notice>
          ) : prefix ? (
            <Notice fill={fill} icon={<FileText className="size-4" />} title="이 말머리 글이 아직 없어요">
              다른 말머리를 골라 보세요.
            </Notice>
          ) : (
            <Notice
              fill={fill}
              icon={board ? <FileText className="size-4" /> : <special.icon className="size-4" />}
              title={board ? '아직 글이 없어요' : EMPTY[special.id][0]}
            >
              {board ? '첫 글을 기다리고 있어요.' : EMPTY[special.id][1]}
            </Notice>
          )
        ) : (
          <>
            <PostView view={view} c={cv} posts={posts} open={open} />
            {/* 무한 스크롤: 목록 끝이 보이면 다음 글 */}
            {c.paging === 'infinite' && <LoadMore onReach={onMore} />}
          </>
        )}
      </Swap>
    </div>
  );
}

/** 말머리 거르기 줄: 전체 · 말머리들 (한 줄, 넘치면 옆으로 밀어서) */
function PrefixFilter({ prefixes, value, onChange }: { prefixes: Prefix[]; value: string | null; onChange: (id: string | null) => void }) {
  const id = useId();
  const items: { id: string | null; prefix?: Prefix }[] = [{ id: null }, ...prefixes.map((x) => ({ id: x.id, prefix: x }))];
  return (
    <div role="radiogroup" aria-label="말머리로 거르기" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pt-0.5 pb-3">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button
            key={it.id ?? 'all'}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(it.id)}
            data-tone={it.prefix?.color}
            className={cn(
              'relative inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors',
              on ? 'border-transparent' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              on && (it.prefix ? 'text-[var(--tone)]' : 'text-text'),
            )}
          >
            {on && (
              <motion.span
                layoutId={`${id}-prefix`}
                transition={spring.snappy}
                className={cn(
                  'absolute inset-0 z-0 rounded-full border',
                  it.prefix
                    ? 'border-[color-mix(in_srgb,var(--tone)_45%,transparent)] bg-[color-mix(in_srgb,var(--tone)_15%,transparent)]'
                    : 'border-border-strong bg-surface-2',
                )}
              />
            )}
            <span className="relative z-[1] inline-flex items-center gap-1">
              {it.prefix?.icon && <NamedIcon name={it.prefix.icon} className="size-3.5" />}
              {it.prefix?.name ?? '전체'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

type Opener = (id: string) => void;

/** 보기 형태대로 글 목록 (공지 · 일반 글 같이 씀) */
function PostView({ view, c, posts, open }: { view: string; c: PostsConfig; posts: PostItem[]; open: Opener }) {
  return view === 'gallery' ? (
    <Gallery c={c} posts={posts} open={open} />
  ) : view === 'feed' ? (
    <FeedList c={c} posts={posts} open={open} />
  ) : view === 'cards' ? (
    <Cards c={c} posts={posts} open={open} />
  ) : view === 'list' ? (
    <List c={c} posts={posts} open={open} />
  ) : (
    <Table c={c} posts={posts} open={open} />
  );
}
/** 목록 한 줄: 누르거나 Enter 로 글 열기 */
const rowProps = (p: PostItem, open: Opener) => ({
  role: 'link' as const,
  tabIndex: 0,
  'aria-label': p.title,
  onClick: () => open(p.id),
  onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && open(p.id),
});

/** 빈 상태 · 안내. fill 이면 남은 높이를 채우고 가운데에 */
function Notice({ icon, title, children, fill = false }: { icon: ReactNode; title: string; children?: ReactNode; fill?: boolean }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-5 py-12 text-center', fill && 'flex-1')}>
      <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">{icon}</span>
      <p className="mt-3 text-[14px] font-medium text-text-muted">{title}</p>
      {children && <p className="mt-1 max-w-sm text-[13px] text-text-subtle">{children}</p>}
    </div>
  );
}

function Prefix({ p }: { p: PostItem }) {
  return <PrefixChip prefix={p.prefix} />;
}

/** 공지 뱃지 (배경색 대신) */
/** 공지 뱃지 (글 목록 · 피드가 같은 모양) */
export function NoticeBadge() {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md bg-accent px-1.5 text-[11px] font-semibold text-on-accent">
      <Megaphone className="size-3" />
      공지
    </span>
  );
}

function Title({ c, p }: { c: PostsConfig; p: PostItem }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {p.notice && <NoticeBadge />}
      <span className={cn('truncate', p.notice && 'font-medium')}>{p.title}</span>
      {p.hasImage && <ImageIcon className="size-3.5 shrink-0 text-text-subtle" aria-label="사진 있음" />}
      {c.colComments && p.comments > 0 && <span className="shrink-0 text-[12px] font-medium text-accent tabular-nums">[{p.comments}]</span>}
    </span>
  );
}

/** 표: 넓을 때 열로, 좁으면 목록처럼 (놓인 칸 폭 기준) */
function Table({ c, posts, open }: { c: PostsConfig; posts: PostItem[]; open: Opener }) {
  const cols = [
    c.colPrefix && '4.5rem',
    c.colNumber && '4rem',
    'minmax(0,1fr)',
    c.colAuthor && '8.5rem',
    c.colDate && '6.5rem',
    c.colViews && '4rem',
    c.colLikes && '4rem',
  ].filter(Boolean) as string[];
  const grid = { gridTemplateColumns: cols.join(' ') };
  const cell = 'truncate text-center text-[13px] text-text-muted tabular-nums';
  return (
    <>
      <div className="hidden @2xl:block">
        <div style={grid} className="grid items-center gap-3 border-y border-border-strong px-2 py-2 text-[12px] font-medium text-text-subtle">
          {c.colPrefix && <span className="text-center">말머리</span>}
          {c.colNumber && <span className="text-center">번호</span>}
          <span>제목</span>
          {c.colAuthor && <span className="text-center">작성자</span>}
          {c.colDate && <span className="text-center">작성일</span>}
          {c.colViews && <span className="text-center">조회</span>}
          {c.colLikes && <span className="text-center">좋아요</span>}
        </div>
        <ul>
          {posts.map((p, i) => (
            <li
              key={p.id}
              {...rowProps(p, open)}
              style={grid}
              className={cn(
                'grid cursor-pointer items-center gap-3 border-b border-border px-2 text-[14px] transition-colors hover:bg-surface-2/60',
                PAD[c.density],
                c.stripes && i % 2 === 1 && 'bg-surface-2/40',
              )}
            >
              {c.colPrefix && (
                <span className="flex justify-center">
                  <Prefix p={p} />
                </span>
              )}
              {c.colNumber && <span className={cell}>{p.number}</span>}
              <Title c={c} p={p} />
              {c.colAuthor && (
                <span className="flex min-w-0 items-center justify-center gap-1.5 text-[13px]">
                  <UserAvatar userId={p.authorId} name={p.author} url={p.authorAvatar} className="size-5 text-[10px]" />
                  <NameTag userId={p.authorId} name={p.author} />
                </span>
              )}
              {c.colDate && <span className={cell}>{formatPostDate(p.createdAt, c.dateFormat)}</span>}
              {c.colViews && <span className={cell}>{compact(p.views)}</span>}
              {c.colLikes && <span className={cell}>{compact(p.likes)}</span>}
            </li>
          ))}
        </ul>
      </div>
      <div className="@2xl:hidden">
        <List c={c} posts={posts} open={open} />
      </div>
    </>
  );
}

function Meta({ c, p }: { c: PostsConfig; p: PostItem }) {
  const parts: ReactNode[] = [];
  if (c.colAuthor)
    parts.push(
      <span key="a" className="inline-flex min-w-0 items-center gap-1">
        <UserAvatar userId={p.authorId} name={p.author} url={p.authorAvatar} className="size-4 text-[8px]" />
        <NameTag userId={p.authorId} name={p.author} />
      </span>,
    );
  if (c.colDate) parts.push(<span key="d">{formatPostDate(p.createdAt, c.dateFormat)}</span>);
  if (c.colViews)
    parts.push(
      <span key="v" className="inline-flex items-center gap-0.5">
        <Eye className="size-3" />
        {compact(p.views)}
      </span>,
    );
  if (c.colLikes)
    parts.push(
      <span key="l" className="inline-flex items-center gap-0.5">
        <Heart className="size-3" />
        {compact(p.likes)}
      </span>,
    );
  if (!parts.length) return null;
  return <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-text-subtle tabular-nums">{parts}</div>;
}

function List({ c, posts, open }: { c: PostsConfig; posts: PostItem[]; open: Opener }) {
  return (
    <ul className="border-t border-border">
      {posts.map((p, i) => (
        <li
          key={p.id}
          {...rowProps(p, open)}
          className={cn(
            'cursor-pointer border-b border-border px-2 text-[14px] transition-colors hover:bg-surface-2/60',
            PAD[c.density],
            c.stripes && i % 2 === 1 && 'bg-surface-2/40',
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            {c.colPrefix && <Prefix p={p} />}
            {c.colNumber && !p.notice && <span className="shrink-0 text-[12px] text-text-subtle tabular-nums">{p.number}</span>}
            <Title c={c} p={p} />
          </div>
          <Meta c={c} p={p} />
        </li>
      ))}
    </ul>
  );
}

function Cards({ c, posts, open }: { c: PostsConfig; posts: PostItem[]; open: Opener }) {
  return (
    <ul className="grid grid-cols-1 gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
      {posts.map((p) => (
        <li
          key={p.id}
          {...rowProps(p, open)}
          className="cursor-pointer overflow-hidden rounded-xl border border-border bg-bg transition-colors hover:border-border-strong"
        >
          <div className="grid aspect-[16/10] place-items-center bg-surface-2 text-text-subtle">
            {p.hasImage ? <ImageIcon className="size-6" /> : <FileText className="size-6" />}
          </div>
          <div className={cn('px-3', PAD[c.density])}>
            <div className="flex min-w-0 items-center gap-1.5">
              {p.notice && <NoticeBadge />}
              {c.colPrefix && <Prefix p={p} />}
              <span className="truncate text-[14px] font-medium">{p.title}</span>
            </div>
            <Meta c={c} p={p} />
            {c.colComments && p.comments > 0 && (
              <p className="mt-1 inline-flex items-center gap-1 text-[12px] text-text-subtle">
                <MessageSquare className="size-3" />
                {p.comments}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 맨 위 공지 (보기 형태와 상관없이 한 줄씩) */
function Pinned({ c, posts, open }: { c: PostsConfig; posts: PostItem[]; open: Opener }) {
  return (
    <ul className="mb-3 overflow-hidden rounded-xl border border-border">
      {posts.map((p) => (
        <li
          key={p.id}
          {...rowProps(p, open)}
          className="flex cursor-pointer items-center gap-2.5 border-b border-border px-3 py-2.5 text-[14px] transition-colors last:border-b-0 hover:bg-surface-2/60"
        >
          <NoticeBadge />
          <PrefixChip prefix={p.prefix} />
          <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
          {c.colComments && p.comments > 0 && <span className="shrink-0 text-[12px] font-medium text-accent tabular-nums">[{p.comments}]</span>}
          <span className="hidden shrink-0 text-[12px] text-text-subtle tabular-nums @md:inline">{formatPostDate(p.createdAt, c.dateFormat)}</span>
        </li>
      ))}
    </ul>
  );
}

/** 갤러리: 대표 사진 바둑판 (사진 없는 글은 첫 글자 대신 글 아이콘) */
function Gallery({ c, posts, open }: { c: PostsConfig; posts: PostItem[]; open: Opener }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 @xl:grid-cols-3 @4xl:grid-cols-4">
      {posts.map((p) => (
        <li key={p.id} {...rowProps(p, open)} className="group cursor-pointer">
          <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-surface-2">
            {p.thumbUrl ? (
              <img
                src={p.thumbUrl}
                alt=""
                loading="lazy"
                draggable={false}
                className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
              />
            ) : (
              <div className="grid size-full place-items-center text-text-subtle">
                <FileText className="size-6" />
              </div>
            )}
            {c.colComments && p.comments > 0 && (
              <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums backdrop-blur-sm">
                <MessageSquare className="size-3" />
                {p.comments}
              </span>
            )}
          </div>
          <div className="mt-2 flex min-w-0 items-center gap-1.5">
            {p.notice && <NoticeBadge />}
            {c.colPrefix && <Prefix p={p} />}
            <span className="truncate text-[14px] font-medium">{p.title}</span>
          </div>
          <Meta c={c} p={p} />
        </li>
      ))}
    </ul>
  );
}

/** 피드: 글 앞부분까지 보이는 카드 (사진이 있으면 오른쪽에 작게) */
function FeedList({ c, posts, open }: { c: PostsConfig; posts: PostItem[]; open: Opener }) {
  return (
    <ul className="flex flex-col gap-3">
      {posts.map((p) => (
        <li
          key={p.id}
          {...rowProps(p, open)}
          className="flex cursor-pointer gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-2/40"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[12px] text-text-subtle">
              <UserAvatar userId={p.authorId} name={p.author} url={p.authorAvatar} className="size-5 text-[10px]" />
              <NameTag userId={p.authorId} name={p.author} className="text-text-muted" />
              <span aria-hidden>·</span>
              <span className="shrink-0 tabular-nums">{formatPostDate(p.createdAt, 'relative')}</span>
            </div>
            <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
              {p.notice && <NoticeBadge />}
              {c.colPrefix && <Prefix p={p} />}
              <span className="truncate text-[15px] font-semibold tracking-tight">{p.title}</span>
            </div>
            {p.excerpt && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-text-muted">{p.excerpt}</p>}
            <div className="mt-2 flex items-center gap-3 text-[12px] text-text-subtle tabular-nums">
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="size-3.5" />
                {compact(p.comments)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Heart className="size-3.5" />
                {compact(p.likes)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="size-3.5" />
                {compact(p.views)}
              </span>
            </div>
          </div>
          {p.thumbUrl && (
            <img src={p.thumbUrl} alt="" loading="lazy" draggable={false} className="size-20 shrink-0 self-center rounded-xl border border-border object-cover @md:size-24" />
          )}
        </li>
      ))}
    </ul>
  );
}

function Paging({ c }: { c: PostsConfig }) {
  if (c.paging === 'none' || c.paging === 'infinite') return null;
  if (c.paging === 'more')
    return (
      <button
        type="button"
        className="h-9 w-full rounded-lg border border-border text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
      >
        더 보기
      </button>
    );
  return (
    <div className="flex items-center justify-center gap-1 text-[13px]">
      <button type="button" aria-label="이전 페이지" className="grid size-8 place-items-center rounded-lg text-text-subtle hover:bg-surface-2">
        <ChevronLeft className="size-4" />
      </button>
      {[1, 2, 3].map((n) => (
        <button
          key={n}
          type="button"
          aria-current={n === 1 ? 'page' : undefined}
          className={cn(
            'grid size-8 place-items-center rounded-lg tabular-nums',
            n === 1 ? 'bg-surface-2 font-medium text-text' : 'text-text-muted hover:bg-surface-2',
          )}
        >
          {n}
        </button>
      ))}
      <button type="button" aria-label="다음 페이지" className="grid size-8 place-items-center rounded-lg text-text-subtle hover:bg-surface-2">
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

