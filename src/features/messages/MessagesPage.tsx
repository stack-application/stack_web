import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpDown, Ban, Check, Flag, LogIn, MessageCircle, MoreVertical, Pencil, Reply, Search, SmilePlus, Trash2, UserRound, X } from 'lucide-react';
import { ReactionPicker } from '@/components/ReactionPicker';
import { Tooltip } from '@/components/ui/Tooltip';
import { ReportDialog } from '@/features/reports/ReportDialog';
import type { ReportTarget } from '@/features/reports/api';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { IconButton } from '@/components/ui/IconButton';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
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
import { Composer, isPlain, MessageContent, plainText, textToDoc } from './Composer';
import { usePageVisible } from '@/hooks/usePageVisible';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { usePageTitle } from '@/hooks/usePageTitle';
import {
  clearConversation,
  deleteMessage,
  editMessage,
  markConversationRead,
  REACTIONS,
  sendMessage,
  toggleReaction,
  useConversations,
  useMessages,
  usePeer,
  useTyping,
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
  usePageTitle('메시지');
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
          <Link
            to="/login"
            className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent hover:bg-accent-hover"
          >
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
                  <motion.li
                    key={c.id}
                    layout="position"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={spring.smooth}
                  >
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
      <UserAvatar userId={c.other.id} name={c.other.name} url={c.other.avatarUrl} className="size-11 shrink-0 text-[16px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn('flex min-w-0 flex-1 text-[14px]', c.unread ? 'font-semibold text-text' : 'font-medium')}>
            <NameTag userId={c.other.id} name={c.other.name} />
          </span>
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
  usePageTitle(peer.data?.person.name, '메시지');
  const [convId, setConvId] = useState<string | null>(null);
  // 대화 목록에 있는 이 사람과의 대화 (상대가 처음 보낸 대화도 목록을 따라 바로 열림)
  const listed = useConversations().data?.find((c) => c.other.handle === peer.data?.person.handle);
  const id = convId ?? peer.data?.conversationId ?? listed?.id ?? null;
  const msgs = useMessages(id);
  const scroller = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  // 신고: 사람(대화 메뉴) · 메시지(상대 말풍선을 누르면)
  const [report, setReport] = useState<{ type: ReportTarget; id: string } | null>(null);
  // 대화 지우기 · 차단은 한 번 더 묻고
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  // 답장할 메시지 (입력 칸 위에 보임)
  const [replying, setReplying] = useState<Message | null>(null);
  // 고치는 중인 내 메시지 (입력 칸에 그 내용)
  const [editing, setEditing] = useState<Message | null>(null);
  const typing = useTyping(id, me);

  // 오래된 것 → 최근 순
  const list = useMemo(() => (msgs.data?.pages.flat() ?? []).slice().reverse(), [msgs.data]);
  const newest = list[list.length - 1]?.id;

  // 목록 미리보기의 마지막 메시지가 이 대화에 보이는 것보다 새로우면(놓친 메시지) 대화를 새로 불러옴.
  // 같은 미리보기로는 한 번만 (지운 대화처럼 서버에서도 안 보이는 것 때문에 계속 부르지 않게)
  const checked = useRef<string | null>(null);
  const newestAt = list[list.length - 1]?.createdAt;
  const { isFetching, data: loaded, refetch } = msgs;
  useEffect(() => {
    if (!id || !listed || listed.id !== id || isFetching || !loaded) return;
    if (checked.current === listed.lastMessageAt) return;
    checked.current = listed.lastMessageAt;
    if (!newestAt || new Date(listed.lastMessageAt).getTime() > new Date(newestAt).getTime()) void refetch();
  }, [id, listed, newestAt, isFetching, loaded, refetch]);

  // 열었을 때 · 새 메시지가 올 때 읽음 — 화면이 보일 때만 (다른 탭 · 앱 뒤에 열어 둔 대화는 안 읽음 → 기기 알림이 감).
  // 보고 있는 대화에 온 메시지는 바로 읽음이 되어 기기 알림이 가지 않음 (push_job 이 잠깐 기다렸다 확인)
  const visible = usePageVisible();
  useEffect(() => {
    if (id && newest && visible) void markConversationRead(qc, id);
  }, [id, newest, visible, qc]);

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
  // 상대가 쓰는 중 표시가 나타나면 (맨 아래를 보고 있을 때) 그만큼 내려 줌
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && typing.peerTyping && el.scrollHeight - el.clientHeight - el.scrollTop < 160) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [typing.peerTyping]);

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
          <UserAvatar userId={person.id} name={person.name} url={person.avatarUrl} className="size-9 shrink-0 text-[14px]" />
          <span className="min-w-0">
            <NameTag userId={person.id} name={person.name} className="flex text-[15px] font-semibold" />
            <span className="block truncate text-[12px] text-text-subtle">@{person.handle}</span>
          </span>
        </Link>
        <IconButton
          ref={moreRef}
          aria-label="대화 메뉴"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
          className="size-9 text-text-muted"
        >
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
            <UserAvatar userId={person.id} name={person.name} url={person.avatarUrl} className="size-16 text-[24px]" />
            <p className="mt-3 text-[15px] font-semibold">{person.name}</p>
            <p className="mt-1 text-[13px] text-text-subtle">첫 메시지를 보내 보세요.</p>
          </div>
        ) : (
          <Bubbles
            list={list}
            me={me}
            peerName={person.name}
            onReport={(id) => setReport({ type: 'message', id })}
            onEdit={(m) => {
              setReplying(null);
              setEditing(m);
            }}
            onDelete={(m) =>
              setAsk({
                title: '메시지를 지울까요?',
                description: '상대 화면에서도 지워지고, 되돌릴 수 없어요.',
                confirmLabel: '지우기',
                run: async () => {
                  if (editing?.id === m.id) setEditing(null);
                  await deleteMessage(qc, m);
                },
              })
            }
            onReply={(m) => {
              setReplying(m);
              document.querySelector<HTMLElement>('[data-composer] .ProseMirror')?.focus();
            }}
            onReact={(m, e) => void toggleReaction(qc, me, m, e).catch((err: Error) => toast(err.message, 'danger'))}
          />
        )}
        {/* 상대가 쓰는 중 */}
        <AnimatePresence initial={false}>
          {typing.peerTyping && !blocked && (
            <motion.div
              key="typing"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={spring.smooth}
              className="overflow-hidden"
            >
              <div className="flex items-end gap-1.5 pt-2.5" role="status" aria-label={`${person.name}님이 쓰는 중`}>
                <span className="inline-flex h-9 items-center gap-1 rounded-2xl rounded-bl-md bg-surface-2 px-3.5">
                  {[0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      className="size-1.5 rounded-full bg-text-subtle"
                      animate={{ opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
                    />
                  ))}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </ScrollArea>

      <Composer
        disabled={blocked}
        me={me}
        replying={replying ? { name: replying.senderId === me ? '나' : person.name, text: replying.body } : null}
        onCancelReply={() => setReplying(null)}
        editing={editing ? { id: editing.id, content: editing.content ?? textToDoc(editing.body), text: editing.body } : null}
        onCancelEdit={() => setEditing(null)}
        onEdit={async (_id, body, content) => {
          const m = editing;
          if (!m) return;
          setEditing(null);
          const plain = isPlain(content);
          try {
            await editMessage(qc, m, plain ? plainText(content) : body, plain ? null : content);
          } catch (e) {
            setEditing(m);
            throw e;
          }
        }}
        onTyping={typing.notify}
        onSend={async (body, content) => {
          // 글자만 있으면(서식 · 목록 · 사진 없이) 블록 없이 글자로만 보내서 가볍게
          const plain = isPlain(content);
          const reply = replying;
          setReplying(null);
          try {
            const conv = await sendMessage(qc, me, person, id, plain ? plainText(content) : body, plain ? null : content, reply?.id ?? null);
            if (!id) setConvId(conv);
          } catch (e) {
            setReplying(reply);
            throw e;
          }
        }}
      />
    </>
  );
}

/**
 * 말풍선: 날짜 줄 · 같은 사람이 이어 쓴 것은 붙여서 · 시간은 묶음 끝에.
 * 말풍선을 누르면 아래에 반응(이모지) · 답장 · (상대 것) 신고. 반응은 말풍선 아래 작은 칩, 답장은 말풍선 위에 원래 말
 */
function Bubbles({
  list,
  me,
  peerName,
  onReport,
  onEdit,
  onDelete,
  onReply,
  onReact,
}: {
  list: Message[];
  me: string;
  peerName: string;
  onReport: (id: string) => void;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  onReact: (m: Message, emoji: string) => void;
}) {
  // 누른 말풍선 (휴대폰에서도 쓰도록 누르기로)
  const [picked, setPicked] = useState<string | null>(null);
  // 모든 이모지 고르기 (누른 메시지)
  const [allFor, setAllFor] = useState<Message | null>(null);
  const allRef = useRef<HTMLButtonElement>(null);
  // 답장의 원래 말로 갔을 때 잠깐 표시
  const [flash, setFlash] = useState<string | null>(null);
  const byId = useMemo(() => new Map(list.map((m) => [m.id, m])), [list]);
  const jump = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
    if (!el) return toast('예전 메시지라 위로 올려서 불러와 주세요.');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400);
  };
  return (
    <>
      <ReactionPicker
        open={!!allFor}
        onClose={() => setAllFor(null)}
        anchor={allRef}
        full
        mine={
          allFor
            ? Object.entries(allFor.reactions)
                .filter(([, who]) => who.includes(me))
                .map(([e]) => e)
            : []
        }
        onPick={(e) => {
          if (allFor) onReact(allFor, e);
          setPicked(null);
        }}
      />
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
            const reactions = Object.entries(m.reactions).filter(([, who]) => who.length > 0);
            const original = m.replyTo ? byId.get(m.replyTo) : undefined;
            const open = picked === m.id;
            return (
              <motion.li
                key={m.id}
                layout="position"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={spring.smooth}
                className="flex flex-col"
              >
                {newDay && <p className="my-3 text-center text-[11.5px] font-medium text-text-subtle">{day}</p>}
                {/* 답장: 말풍선 위에 누구의 어떤 말인지 (흐린 작은 말풍선이 뒤에 살짝 깔림 · 누르면 그 메시지로) */}
                {m.replyTo && (
                  <button
                    type="button"
                    onClick={() => jump(m.replyTo!)}
                    className={cn('mt-2.5 flex max-w-[min(78%,520px)] min-w-0 flex-col gap-0.5 text-left', mine ? 'items-end self-end' : 'items-start self-start')}
                  >
                    <span className="inline-flex items-center gap-1 px-1 text-[11.5px] text-text-subtle">
                      <Reply className={cn('size-3', mine && '-scale-x-100')} />
                      {original ? (original.senderId === me ? '내 메시지에 답장' : `${peerName}님 메시지에 답장`) : '예전 메시지에 답장'}
                    </span>
                    <span
                      className={cn(
                        'relative -mb-3 max-w-full truncate rounded-2xl bg-surface-2/60 px-3 pt-1.5 pb-4 text-[12.5px] text-text-muted transition-colors hover:bg-surface-2',
                        mine ? 'rounded-br-md' : 'rounded-bl-md',
                      )}
                    >
                      {original ? (original.deleted ? '지워진 메시지' : original.body) : '예전 메시지'}
                    </span>
                  </button>
                )}
                <div
                  className={cn(
                    'relative flex items-end gap-1.5',
                    mine ? 'flex-row-reverse' : 'flex-row',
                    m.replyTo ? 'mt-0' : joinPrev ? 'mt-0.5' : 'mt-2.5',
                  )}
                >
                  <div
                    data-msg={m.id}
                    onClick={
                      m.pending || m.deleted
                        ? undefined
                        : (e) => !(e.target as HTMLElement).closest('a, img, button') && setPicked((v) => (v === m.id ? null : m.id))
                    }
                    className={cn(
                      'max-w-[min(78%,520px)] cursor-pointer px-3.5 py-2 text-[14.5px] leading-relaxed break-words whitespace-pre-wrap transition-shadow duration-300',
                      m.deleted
                        ? 'cursor-default border border-dashed border-border-strong bg-transparent text-text-subtle italic'
                        : mine
                          ? 'bg-accent text-on-accent'
                          : 'bg-surface-2 text-text',
                      // 이어진 말풍선은 맨 아래 것만 꼬리 모서리 (위 것들은 둥글게)
                      'rounded-2xl',
                      !joinNext && (mine ? 'rounded-br-md' : 'rounded-bl-md'),
                      m.pending && 'opacity-60',
                      (open || flash === m.id) && 'ring-2 ring-border-strong',
                    )}
                  >
                    {m.deleted ? '지워진 메시지' : m.content ? <MessageContent doc={m.content} /> : m.body}
                  </div>
                  {!joinNext && !reactions.length && (
                    <span className="mb-0.5 shrink-0 text-[10.5px] text-text-subtle tabular-nums">
                      {m.editedAt && !m.deleted && '수정됨 · '}
                      {timeLabel(m.createdAt)}
                    </span>
                  )}
                </div>

                {/* 반응: 말풍선 아래 작은 칩 (누르면 나도 · 빼기) */}
                <AnimatePresence initial={false}>
                  {reactions.length > 0 && (
                    <motion.div
                      key="reactions"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={spring.smooth}
                      className="overflow-hidden"
                    >
                      <div className={cn('flex flex-wrap items-center gap-1 pt-1', mine ? 'justify-end' : 'justify-start')}>
                        <AnimatePresence initial={false} mode="popLayout">
                          {reactions.map(([emoji, who]) => {
                            const on = who.includes(me);
                            return (
                              <motion.button
                                key={emoji}
                                layout
                                type="button"
                                initial={{ opacity: 0, scale: 0.6 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.6 }}
                                transition={spring.snappy}
                                whileTap={{ scale: 0.92 }}
                                onClick={() => onReact(m, emoji)}
                                aria-pressed={on}
                                aria-label={`${emoji} ${who.length}`}
                                className={cn(
                                  'inline-flex h-6 items-center gap-1 rounded-full border px-1.5 text-[12px] tabular-nums transition-colors',
                                  on ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border bg-surface text-text-muted hover:border-border-strong',
                                )}
                              >
                                <span className="text-[13px] leading-none">{emoji}</span>
                                {who.length > 1 && <AnimatedNumber value={who.length} />}
                              </motion.button>
                            );
                          })}
                        </AnimatePresence>
                        {!joinNext && (
                          <span className="ml-1 text-[10.5px] text-text-subtle tabular-nums">
                            {m.editedAt && !m.deleted && '수정됨 · '}
                            {timeLabel(m.createdAt)}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 누르면: 반응 · 답장 · 신고 */}
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={spring.smooth}
                      className="overflow-hidden"
                    >
                      <div className={cn('flex pt-1.5', mine ? 'justify-end' : 'justify-start')}>
                        <div className="flex items-center gap-0.5 rounded-full border border-border bg-surface p-1 shadow-[0_6px_20px_rgb(0_0_0/0.12)]">
                          {REACTIONS.map((e) => (
                            <motion.button
                              key={e}
                              type="button"
                              whileTap={{ scale: 0.85 }}
                              transition={spring.snappy}
                              onClick={() => {
                                setPicked(null);
                                onReact(m, e);
                              }}
                              aria-label={`${e} 반응`}
                              className={cn(
                                'grid size-8 place-items-center rounded-full text-[17px] transition-colors hover:bg-surface-2',
                                m.reactions[e]?.includes(me) && 'bg-accent-soft',
                              )}
                            >
                              {e}
                            </motion.button>
                          ))}
                          <Tooltip label="모든 이모지" side="top">
                            <button
                              ref={allFor?.id === m.id ? allRef : undefined}
                              type="button"
                              aria-label="모든 이모지"
                              onClick={(ev) => {
                                allRef.current = ev.currentTarget;
                                setAllFor(m);
                              }}
                              className="grid size-8 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                            >
                              <SmilePlus className="size-4" />
                            </button>
                          </Tooltip>
                          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                          <button
                            type="button"
                            onClick={() => {
                              setPicked(null);
                              onReply(m);
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
                          >
                            <Reply className="size-3.5" />
                            답장
                          </button>
                          {mine && (
                            <>
                              <Tooltip label="고치기" side="top">
                                <button
                                  type="button"
                                  aria-label="메시지 고치기"
                                  onClick={() => {
                                    setPicked(null);
                                    onEdit(m);
                                  }}
                                  className="grid size-8 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                              </Tooltip>
                              <Tooltip label="지우기" side="top">
                                <button
                                  type="button"
                                  aria-label="메시지 지우기"
                                  onClick={() => {
                                    setPicked(null);
                                    onDelete(m);
                                  }}
                                  className="grid size-8 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </Tooltip>
                            </>
                          )}
                          {!mine && (
                            <Tooltip label="이 메시지 신고" side="top">
                              <button
                                type="button"
                                aria-label="이 메시지 신고"
                                onClick={() => {
                                  setPicked(null);
                                  onReport(m.id);
                                }}
                                className="grid size-8 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
                              >
                                <Flag className="size-3.5" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </>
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
