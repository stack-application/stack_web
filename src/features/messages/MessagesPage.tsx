import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUp, ArrowUpDown, Ban, Check, Flag, LogIn, MessageCircle, MoreVertical, Paperclip, Search, Trash2, UserRound, X } from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';
import { ReportDialog } from '@/features/reports/ReportDialog';
import type { ReportTarget } from '@/features/reports/api';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import { slashFile } from '@/features/posts/editor/slash';
import { uploadMessageFile } from '@/features/posts/files';
import { PostEditor } from '@/features/posts/editor/PostEditor';
import { PostContent } from '@/features/posts/PostContent';
import { dropAutoTrailing, summarize } from '@/features/posts/editor/extensions';
import { uploadMessageImage } from '@/features/posts/api';
import { Link, useNavigate, useParams } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { IconButton } from '@/components/ui/IconButton';
import { LoadMore } from '@/components/ui/LoadMore';
import { AskDialog, type ConfirmAsk } from '@/components/ui/ConfirmDialog';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { askBlock } from '@/features/friends/confirms';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useAuth, useUserId } from '@/features/auth/session';
import { profileHref } from '@/features/profile/publicProfile';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import {
  clearConversation,
  markConversationRead,
  sendMessage,
  useConversations,
  useMessages,
  usePeer,
  type ConversationItem,
  type Message,
} from './api';

/**
 * 메시지 (/messages · /messages/:handle)
 * - 넓은 화면: 왼쪽 대화 목록 + 오른쪽 대화
 * - 휴대폰: 목록 → 누르면 대화 (뒤로 가기로 목록)
 * 대화창은 본문 칸 높이에 꽉 맞춤 (메시지는 안쪽에서 스크롤, 입력 칸은 늘 아래)
 */
export function MessagesPage() {
  const { handle } = useParams();
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const wide = useIsDesktop();

  if (ready && !uid)
    return (
      <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8">
        <h1 className="text-2xl font-semibold tracking-tight">메시지</h1>
        <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
            <LogIn className="size-4" />
          </span>
          <p className="mt-3 text-[14px] font-medium">로그인하고 메시지를 주고받아 보세요</p>
          <Link to="/login" className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent hover:bg-accent-hover">
            로그인
          </Link>
        </div>
      </div>
    );

  return (
    <div className="relative flex-1">
      <div className="absolute inset-0 flex">
        {(wide || !handle) && (
          <aside className={cn('flex min-h-0 min-w-0 flex-col', wide ? 'w-[320px] shrink-0 border-r border-border' : 'flex-1')}>
            <ConversationList active={handle} />
          </aside>
        )}
        {(wide || handle) && (
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Swap id={handle ?? 'none'} className="flex min-h-0 flex-1 flex-col" fill>
              {handle ? <Thread key={handle} handle={handle} showBack={!wide} /> : <NoThread />}
            </Swap>
          </section>
        )}
      </div>
    </div>
  );
}

type Sort = 'recent' | 'unread' | 'name';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'recent', label: '최근순' },
  { id: 'unread', label: '안 읽은 것 먼저' },
  { id: 'name', label: '이름순' },
];

function ConversationList({ active }: { active?: string }) {
  const list = useConversations();
  const [sort, setSort] = useState<Sort>('recent');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const sortRef = useRef<HTMLButtonElement>(null);
  const q = query.trim().toLowerCase();
  // 찾기: 이름 · 아이디 · 마지막 메시지 / 정렬: 최근 · 안 읽은 것 먼저(그다음 최근) · 이름
  const items = useMemo(() => {
    const all = (list.data ?? []).filter(
      (c) => !q || c.other.name.toLowerCase().includes(q) || c.other.handle.includes(q) || c.lastMessage.toLowerCase().includes(q),
    );
    if (sort === 'name') return [...all].sort((a, b) => a.other.name.localeCompare(b.other.name, 'ko'));
    if (sort === 'unread') return [...all].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.lastMessageAt.localeCompare(a.lastMessageAt));
    return all;
  }, [list.data, q, sort]);
  const closeSearch = () => {
    setQuery('');
    setSearching(false);
  };

  return (
    <>
      {/* 머리: 오른쪽 대화 머리와 같은 높이 · 같은 밑줄. 오른쪽에 찾기 · 정렬 (찾기를 누르면 머리가 입력 칸으로) */}
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-border pr-3 pl-5 lg:h-16">
        <Swap id={searching ? 'search' : 'title'} row className="flex-1">
          {searching ? (
            <div className="flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border border-border-strong bg-bg pr-[3px] pl-2.5 transition-colors focus-within:border-accent">
              <Search className="size-3.5 shrink-0 text-text-subtle" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && closeSearch()}
                maxLength={40}
                // 입력 칸 기본 폭(글자 20개)이 머리 줄을 밀어내지 않게 — 폭은 남은 자리만큼
                size={1}
                placeholder="이름 · 아이디 · 메시지로 찾기"
                aria-label="대화 찾기"
                className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-text-subtle"
              />
              <IconButton aria-label="찾기 닫기" onClick={closeSearch} className="size-7 text-text-subtle">
                <X className="size-3.5" />
              </IconButton>
            </div>
          ) : (
            <h1 className="text-[18px] font-semibold tracking-tight">메시지</h1>
          )}
        </Swap>
        {!searching && (
          <Tooltip label="찾기" side="bottom">
            <IconButton aria-label="대화 찾기" onClick={() => setSearching(true)} className="size-8 text-text-muted">
              <Search className="size-4" />
            </IconButton>
          </Tooltip>
        )}
        <Tooltip label="정렬" side="bottom">
          <IconButton
            ref={sortRef}
            aria-label={`정렬: ${SORTS.find((x) => x.id === sort)!.label}`}
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
            className={cn('size-8', sort === 'recent' ? 'text-text-muted' : 'text-accent')}
          >
            <ArrowUpDown className="size-4" />
          </IconButton>
        </Tooltip>
        <Menu open={menu} onClose={() => setMenu(false)} anchor={sortRef} placement="bottom-end" label="정렬" width={180}>
          {SORTS.map((o) => (
            <MenuItem
              key={o.id}
              hint={sort === o.id ? <Check className="size-4 text-accent" /> : undefined}
              onSelect={() => {
                setSort(o.id);
                setMenu(false);
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </Menu>
      </div>
      {/* 비어 있으면 목록 칸 가운데에 안내 (스크롤 영역 대신 남은 높이를 채움) */}
      <Swap id={list.isPending ? 'loading' : items.length ? 'list' : q ? 'none-found' : 'empty'} className="flex min-h-0 flex-1 flex-col" fill>
        {list.isPending ? (
          <div className="flex flex-col gap-1 px-3 pt-2" aria-busy>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-surface" />
            ))}
          </div>
        ) : !items.length ? (
          <div className="grid flex-1 place-items-center px-6 pb-14 text-center">
            <div className="flex flex-col items-center">
              <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
                {q ? <Search className="size-4" /> : <MessageCircle className="size-4" />}
              </span>
              <p className="mt-3 text-[14px] font-medium text-text-muted">{q ? `‘${query.trim()}’ 에 맞는 대화가 없어요` : '아직 대화가 없어요'}</p>
              <p className="mt-1 text-[13px] text-text-subtle">{q ? '다른 말로 찾아 보세요.' : '친구나 다른 사람의 프로필에서 메시지를 보내 보세요.'}</p>
            </div>
          </div>
        ) : (
          <ScrollArea outerClassName="flex-1 min-h-0" className="px-2 pt-2 pb-4">
            <ul className="flex flex-col gap-px">
              <AnimatePresence initial={false}>
                {items.map((c) => (
                  <motion.li key={c.id} layout="position" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
                    <ConversationRow c={c} active={active === c.other.handle} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </ScrollArea>
        )}
      </Swap>
    </>
  );
}

function ConversationRow({ c, active }: { c: ConversationItem; active: boolean }) {
  return (
    <Link
      to={`/messages/${c.other.handle}`}
      className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors', active ? 'bg-surface-2' : 'hover:bg-surface-2/60')}
    >
      <UserAvatar name={c.other.name} url={c.other.avatarUrl} className="size-11 shrink-0 text-[16px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-[14px]', c.unread ? 'font-semibold text-text' : 'font-medium')}>{c.other.name}</span>
          <span className="shrink-0 text-[11.5px] text-text-subtle tabular-nums">{formatPostDate(c.lastMessageAt, 'relative')}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-[13px]', c.unread ? 'text-text' : 'text-text-muted')}>
            {c.lastFromMe && <span className="text-text-subtle">나: </span>}
            {c.lastMessage}
          </span>
          <AnimatePresence initial={false}>
            {c.unread > 0 && (
              <motion.span
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={spring.snappy}
                className="shrink-0 rounded-full bg-accent px-1.5 text-[11px] leading-[18px] font-semibold text-on-accent tabular-nums"
              >
                {c.unread > 99 ? '99+' : c.unread}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Link>
  );
}

function NoThread() {
  return (
    <div className="grid flex-1 place-items-center px-6 text-center">
      <div className="flex flex-col items-center">
        <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-text-subtle">
          <MessageCircle className="size-5" />
        </span>
        <p className="mt-3 text-[15px] font-medium">대화를 골라 주세요</p>
        <p className="mt-1 text-[13px] text-text-subtle">왼쪽에서 대화를 고르거나, 프로필에서 메시지를 보내 보세요.</p>
      </div>
    </div>
  );
}

/** 한 대화: 머리(상대) · 메시지(위로 올리면 예전 것) · 입력 칸 */
function Thread({ handle, showBack }: { handle: string; showBack: boolean }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useUserId()!;
  const peer = usePeer(handle);
  const [convId, setConvId] = useState<string | null>(null);
  const id = convId ?? peer.data?.conversationId ?? null;
  const msgs = useMessages(id);
  const scroller = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  // 신고: 사람(대화 메뉴) · 메시지(상대 말풍선을 누르면)
  const [report, setReport] = useState<{ type: ReportTarget; id: string } | null>(null);
  // 대화 지우기 · 차단은 한 번 더 묻고
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);

  // 오래된 것 → 최근 순
  const list = useMemo(() => (msgs.data?.pages.flat() ?? []).slice().reverse(), [msgs.data]);
  const newest = list[list.length - 1]?.id;

  // 열었을 때 · 새 메시지가 올 때 읽음
  useEffect(() => {
    if (id && newest) void markConversationRead(qc, id);
  }, [id, newest, qc]);

  // 스크롤: 처음 · 새 메시지는 맨 아래로 (위에서 예전 것을 보고 있으면 그대로), 예전 것을 불러오면 보던 자리 유지
  const prev = useRef({ height: 0, newest: undefined as string | undefined, count: 0 });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const p = prev.current;
    const nearBottom = p.height - el.clientHeight - el.scrollTop < 120 || p.count === 0;
    if (newest !== p.newest) {
      if (nearBottom || list[list.length - 1]?.senderId === me) el.scrollTop = el.scrollHeight;
    } else if (list.length > p.count) {
      el.scrollTop += el.scrollHeight - p.height;
    }
    prev.current = { height: el.scrollHeight, newest, count: list.length };
  }, [list, newest, me]);

  if (peer.isPending) return <div className="flex-1" aria-busy />;
  if (!peer.data)
    return (
      <div className="grid flex-1 place-items-center text-center">
        <div className="flex flex-col items-center">
          <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
            <UserRound className="size-4" />
          </span>
          <p className="mt-3 text-[14px] font-medium">없는 사용자예요</p>
        </div>
      </div>
    );
  const person = peer.data.person;
  const blocked = peer.data.blocked;

  return (
    <>
      {/* 머리: (휴대폰) 뒤로 · 상대 · 더 보기 */}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 lg:h-16 lg:px-5">
        {showBack && (
          <IconButton aria-label="대화 목록으로" onClick={() => navigate('/messages')} className="size-9 text-text-muted">
            <ArrowLeft className="size-[18px]" />
          </IconButton>
        )}
        <Link to={profileHref(person.handle)} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg">
          <UserAvatar name={person.name} url={person.avatarUrl} className="size-9 shrink-0 text-[14px]" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold">{person.name}</span>
            <span className="block truncate text-[12px] text-text-subtle">@{person.handle}</span>
          </span>
        </Link>
        <IconButton ref={moreRef} aria-label="대화 메뉴" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="size-9 text-text-muted">
          <MoreVertical className="size-4" />
        </IconButton>
        <Menu open={menu} onClose={() => setMenu(false)} anchor={moreRef} placement="bottom-end" label="대화 메뉴" width={210}>
          <MenuItem
            icon={<Trash2 className="size-4" />}
            disabled={!id}
            onSelect={() => {
              setMenu(false);
              if (id)
                setAsk({
                  title: '대화를 지울까요?',
                  description: '내 쪽에서만 지금까지의 메시지가 사라지고, 되돌릴 수 없어요. 상대에게는 그대로 남아요.',
                  confirmLabel: '지우기',
                  run: async () => {
                    await clearConversation(qc, id);
                    toast('대화를 지웠어요. 상대에게는 그대로 남아요.');
                    navigate('/messages');
                  },
                });
            }}
          >
            대화 지우기 (내 쪽만)
          </MenuItem>
          <MenuItem
            icon={<Ban className="size-4" />}
            danger={!blocked}
            onSelect={() => {
              setMenu(false);
              setAsk(askBlock(qc, person, blocked));
            }}
          >
            {blocked ? '차단 풀기' : '차단하기'}
          </MenuItem>
          <MenuItem
            icon={<Flag className="size-4" />}
            danger
            onSelect={() => {
              setMenu(false);
              setReport({ type: 'user', id: person.id });
            }}
          >
            신고하기
          </MenuItem>
        </Menu>
        <AskDialog ask={ask} onClose={() => setAsk(null)} />
        <ReportDialog open={!!report} onClose={() => setReport(null)} type={report?.type ?? 'user'} target={report?.id ?? person.id} />
      </div>

      {/* 메시지 */}
      <ScrollArea ref={scroller} outerClassName="flex-1 min-h-0" className="px-3 py-4 lg:px-6">
        {msgs.hasNextPage && <LoadMore onReach={() => !msgs.isFetchingNextPage && void msgs.fetchNextPage()} />}
        {!id || (!msgs.isPending && !list.length) ? (
          <div className="flex flex-col items-center py-16 text-center">
            <UserAvatar name={person.name} url={person.avatarUrl} className="size-16 text-[24px]" />
            <p className="mt-3 text-[15px] font-semibold">{person.name}</p>
            <p className="mt-1 text-[13px] text-text-subtle">첫 메시지를 보내 보세요.</p>
          </div>
        ) : (
          <Bubbles list={list} me={me} onReport={(id) => setReport({ type: 'message', id })} />
        )}
      </ScrollArea>

      <Composer
        disabled={blocked}
        me={me}
        onSend={async (body, content) => {
          // 글자만 있으면(서식 · 목록 · 사진 없이) 블록 없이 글자로만 보내서 가볍게
          const plain = isPlain(content);
          const conv = await sendMessage(qc, me, person, id, plain ? plainText(content) : body, plain ? null : content);
          if (!id) setConvId(conv);
        }}
      />
    </>
  );
}

/** 말풍선: 날짜 줄 · 같은 사람이 이어 쓴 것은 붙여서 · 시간은 묶음 끝에 */
function Bubbles({ list, me, onReport }: { list: Message[]; me: string; onReport: (id: string) => void }) {
  // 상대 말풍선을 누르면 그 아래 '신고' (휴대폰에서도 쓰도록 누르기로)
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <ol className="flex flex-col">
      <AnimatePresence initial={false}>
        {list.map((m, i) => {
          const prev = list[i - 1];
          const next = list[i + 1];
          const day = dayLabel(m.createdAt);
          const newDay = !prev || dayLabel(prev.createdAt) !== day;
          const mine = m.senderId === me;
          const joinPrev = !newDay && prev?.senderId === m.senderId && minutes(prev.createdAt, m.createdAt) < 3;
          const joinNext = !!next && next.senderId === m.senderId && dayLabel(next.createdAt) === day && minutes(m.createdAt, next.createdAt) < 3;
          return (
            <motion.li key={m.id} layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring.smooth} className="flex flex-col">
              {newDay && <p className="my-3 text-center text-[11.5px] font-medium text-text-subtle">{day}</p>}
              <div className={cn('flex items-end gap-1.5', mine ? 'flex-row-reverse' : 'flex-row', joinPrev ? 'mt-0.5' : 'mt-2.5')}>
                <div
                  onClick={mine || m.pending ? undefined : (e) => !(e.target as HTMLElement).closest('a, img') && setPicked((v) => (v === m.id ? null : m.id))}
                  className={cn(
                    'max-w-[min(78%,520px)] px-3.5 py-2 text-[14.5px] leading-relaxed break-words whitespace-pre-wrap',
                    mine ? 'bg-accent text-on-accent' : 'cursor-pointer bg-surface-2 text-text',
                    mine ? 'rounded-2xl rounded-br-md' : 'rounded-2xl rounded-bl-md',
                    m.pending && 'opacity-60',
                    picked === m.id && 'ring-2 ring-border-strong',
                  )}
                >
                  {m.content ? <MessageContent doc={m.content} /> : m.body}
                </div>
                {!joinNext && <span className="mb-0.5 shrink-0 text-[10.5px] text-text-subtle tabular-nums">{timeLabel(m.createdAt)}</span>}
              </div>
              <AnimatePresence initial={false}>
                {picked === m.id && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth} className="overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setPicked(null);
                        onReport(m.id);
                      }}
                      className="mt-1 inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[12px] text-text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                    >
                      <Flag className="size-3.5" />
                      이 메시지 신고
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}

const minutes = (a: string, b: string) => Math.abs(new Date(b).getTime() - new Date(a).getTime()) / 60_000;
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return '오늘';
  if (d.toDateString() === y.toDateString()) return '어제';
  return `${d.getFullYear() !== today.getFullYear() ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일`;
};
const timeLabel = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 입력 칸: Enter 보내기 · Shift+Enter 줄바꿈 · 내용만큼 늘어남 (5줄까지) */
/** 빈 문서인지 (글자도 사진도 없음) */
const isEmptyDoc = (d: JSONContent) => {
  const { excerpt, hasImage } = summarize(d);
  return !excerpt && !hasImage;
};
const EMPTY: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

/**
 * 입력 칸: 댓글과 같은 블록 에디터 (서식 · 목록 · 인용 · 코드 · 사진 · 링크, '/' 메뉴)
 * Enter 보내기 · Shift+Enter 줄바꿈 (목록 · 코드 블록 안에서는 Enter 가 원래대로). 길어지면 칸 안에서 스크롤
 */
function Composer({ disabled, me, onSend }: { disabled: boolean; me: string; onSend: (body: string, content: JSONContent) => Promise<void> }) {
  const doc = useRef<JSONContent>(EMPTY);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const editor = useRef<Editor | null>(null);
  const send = async () => {
    if (busy || disabled || isEmptyDoc(doc.current)) return;
    const content = trimTrailing(dropAutoTrailing(doc.current));
    const { excerpt, hasImage } = summarize(content);
    const body = (excerpt || (hasImage ? '(사진)' : '')).slice(0, 2000);
    setBusy(true);
    setRestore(null);
    // 칸은 바로 비움 (보내는 동안에도 다음 말을 쓸 수 있게). 실패하면 되돌림
    doc.current = EMPTY;
    setEmpty(true);
    setRound((n) => n + 1);
    try {
      await onSend(body, content);
    } catch (e) {
      doc.current = content;
      setEmpty(false);
      setRound((n) => n + 1);
      setRestore(content);
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  // 실패했을 때 다시 넣을 내용
  const [restore, setRestore] = useState<JSONContent | null>(null);
  return (
    // 구분선 없이 아래에 떠 있는 한 줄 칸: [사진] 글 [보내기]. 칸 높이 44 = 버튼 32 + 위아래 6
    <div className="shrink-0 px-3 pt-1 pb-3 lg:px-5 lg:pb-4">
      <Swap id={disabled ? 'off' : 'on'}>
        {disabled ? (
          <p className="rounded-[22px] bg-surface py-3 text-center text-[13px] text-text-subtle">차단한 사람이에요. 차단을 풀면 메시지를 보낼 수 있어요.</p>
        ) : (
          <div
            data-editor-box
            className="flex cursor-text items-end gap-1 rounded-[22px] border border-border bg-surface p-1.5 transition-colors duration-150 focus-within:border-border-strong"
          >
            {/* 첨부: 사진은 사진으로, 문서 · 압축 · 소리 · 영상은 파일로 */}
            <Tooltip label="사진 · 파일 첨부" side="top">
              <IconButton aria-label="사진 · 파일 첨부" onClick={() => editor.current && slashFile.get(editor.current)?.()} className="size-8 shrink-0 rounded-full text-text-subtle hover:text-text">
                <Paperclip className="size-[18px]" />
              </IconButton>
            </Tooltip>
            <ScrollArea outerClassName="min-w-0 flex-1 max-h-[180px]" className="px-1 py-1 [&_.post-content]:text-[14.5px] [&_.post-content]:leading-6">
              <PostEditor
                key={round}
                variant="comment"
                stackId=""
                uid={me}
                initial={restore ?? EMPTY}
                placeholder="메시지 보내기"
                autoFocus={round > 0}
                enterSubmits
                upload={(f) => uploadMessageImage(me, f)}
                uploadFile={(f) => uploadMessageFile(me, f)}
                files
                onReady={(e) => (editor.current = e)}
                onSubmit={() => void send()}
                onChange={(d) => {
                  doc.current = d;
                  setEmpty(isEmptyDoc(d));
                }}
              />
            </ScrollArea>
            {/* 쓸 게 있으면 포인트 색, 비었으면 옅게 (흐리게 비치는 포인트 색 대신) */}
            <motion.button
              type="button"
              aria-label="보내기"
              disabled={empty || busy}
              onClick={() => void send()}
              whileTap={{ scale: 0.9 }}
              transition={spring.snappy}
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-150',
                empty ? 'bg-surface-2 text-text-subtle' : 'bg-accent text-on-accent hover:bg-accent-hover',
              )}
            >
              <ArrowUp className="size-4" strokeWidth={2.4} />
            </motion.button>
          </div>
        )}
      </Swap>
    </div>
  );
}

/** 말풍선 안 블록 내용 (댓글 보기 틀 · 글자색은 말풍선을 따라감) */
function MessageContent({ doc }: { doc: JSONContent }) {
  return (
    <div className="message-content">
      <PostContent doc={doc} variant="comment" files />
    </div>
  );
}

/** 서식 · 목록 · 사진 없이 문단 글자만인지 (그러면 블록 없이 보냄) */
function isPlain(d: JSONContent): boolean {
  return (d.content ?? []).every((n) => n.type === 'paragraph' && (n.content ?? []).every((t) => t.type === 'hardBreak' || (t.type === 'text' && !t.marks?.length)));
}
const NL = String.fromCharCode(10);
/** 끝에 남은 빈 문단 빼기 (목록에서 빠져나오며 생긴 빈 줄 등) */
function trimTrailing(d: JSONContent): JSONContent {
  const content = [...(d.content ?? [])];
  while (content.length > 1 && content[content.length - 1]!.type === 'paragraph' && !(content[content.length - 1]!.content ?? []).length) content.pop();
  return { ...d, content };
}
/** 문단 글자 그대로 (줄바꿈 살려서) */
function plainText(d: JSONContent) {
  return (d.content ?? [])
    .map((p) => (p.content ?? []).map((t) => (t.type === 'hardBreak' ? NL : (t.text ?? ''))).join(''))
    .join(NL)
    .trim()
    .slice(0, 2000);
}
