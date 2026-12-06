import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Copy, Crown, LogIn, MoreHorizontal, Pencil, Reply, ShieldCheck, Trash2 } from 'lucide-react';
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { LoadMore } from '@/components/ui/LoadMore';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { toast } from '@/components/ui/Toaster';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { signInWithGoogle } from '@/features/auth/api';
import { useUserId } from '@/features/auth/session';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { Composer, isPlain, MessageContent, plainText, textToDoc } from '@/features/messages/Composer';
import { uploadPostImage } from '@/features/posts/api';
import { uploadPostFile } from '@/features/posts/files';
import { profileHref } from '@/features/profile/publicProfile';
import { useCanWriteBoard, type Board } from '@/features/stacks/boards/api';
import { useClasses, useMyStatus, type StackClass } from '@/features/stacks/members/api';
import { useMe } from '@/features/auth/useMe';
import { spring } from '@/lib/motion';
import type { StackSummary } from '@/features/stacks/types';
import { cn } from '@/lib/cn';
import { deleteChat, editChat, sendChat, useChatMessages, useChatPeople, useChatRealtime, useChatTyping, type ChatMessage, type ChatPerson } from './api';

const timeLabel = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return '오늘';
  if (d.toDateString() === y.toDateString()) return '어제';
  return `${d.getFullYear() === today.getFullYear() ? '' : `${d.getFullYear()}년 `}${d.getMonth() + 1}월 ${d.getDate()}일`;
};
/** 같은 사람이 5분 안에 이어 쓴 것은 이름 · 사진 없이 붙임 */
const joined = (a: ChatMessage | undefined, b: ChatMessage) =>
  !!a && a.author.id === b.author.id && new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() < 5 * 60_000 && !b.replyTo;

/**
 * Stack 채팅방 (게시판 종류 'chat'): 읽을 수 있는 사람끼리 실시간 대화.
 * 메시지를 누르면 답장 · (내 것 · 게시판 관리 권한) 지우기. 쓰기 권한이 없으면 보기만
 */
export function ChatRoom({ stack, board }: { stack: StackSummary; board: Board }) {
  const qc = useQueryClient();
  const me = useUserId();
  const msgs = useChatMessages(board.id);
  useChatRealtime(me ? board.id : undefined);
  const canWrite = useCanWriteBoard(board.id).data ?? false;
  const canManage = useMyStatus(stack.id).data?.permissions.includes('manage_boards') ?? false;
  // ⋯ 메뉴를 연 메시지
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [replying, setReplying] = useState<ChatMessage | null>(null);
  // 고치는 중인 내 메시지 (입력 칸에 그 내용)
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  // 이름 옆 배지: 역할 · 클래스 (클래스는 높은 것부터 2개)
  const people = useChatPeople(stack.id, (msgs.data?.pages.flat() ?? []).map((m) => m.author.id)).data ?? new Map();
  const classes = useClasses(stack.id).data ?? [];
  const myName = useMe().data?.displayName ?? '';
  const typing = useChatTyping(canWrite ? board.id : undefined, me, myName);
  const [removing, setRemoving] = useState<ChatMessage | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // 오래된 것 → 최근 순
  const list = useMemo(() => (msgs.data?.pages.flat() ?? []).slice().reverse(), [msgs.data]);
  const byId = useMemo(() => new Map(list.map((m) => [m.id, m])), [list]);
  const newest = list[list.length - 1]?.id;

  // 스크롤: 처음 · 새 메시지는 맨 아래로 (예전 것을 보고 있으면 그대로), 예전 것을 불러오면 보던 자리 유지
  const prev = useRef({ height: 0, newest: undefined as string | undefined, count: 0 });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const p = prev.current;
    const nearBottom = p.height - el.clientHeight - el.scrollTop < 120 || p.count === 0;
    if (newest !== p.newest) {
      if (nearBottom || list[list.length - 1]?.author.id === me) el.scrollTop = el.scrollHeight;
    } else if (list.length > p.count) {
      el.scrollTop += el.scrollHeight - p.height;
    }
    prev.current = { height: el.scrollHeight, newest, count: list.length };
  }, [list, newest, me]);

  const jump = (id: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-msg="${id}"]`);
    if (!el) return toast('원래 메시지는 위로 더 올려야 보여요.');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.animate([{ background: 'var(--c-accent-soft)' }, { background: 'transparent' }], { duration: 1200, easing: 'ease-out' });
  };

  return (
    <div className="relative flex-1">
      <div className="absolute inset-0 flex flex-col">
        {/* 머리: 아이콘 · 이름 · 설명 */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-border pb-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-text-muted">
            <NamedIcon name={board.icon} className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] leading-snug font-semibold tracking-tight">{board.name}</p>
            {board.description && <p className="truncate text-[12.5px] text-text-subtle">{board.description}</p>}
          </div>
        </div>

        {!me ? (
          <div className="grid flex-1 place-items-center text-center">
            <div className="flex flex-col items-center">
              <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
                <LogIn className="size-4" />
              </span>
              <p className="mt-3 text-[14px] font-medium">로그인하고 Stack 사람들과 이야기해 보세요</p>
              <button
                type="button"
                onClick={() => void signInWithGoogle(window.location.pathname + window.location.search)}
                className="mt-4 inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent hover:bg-accent-hover"
              >
                로그인
              </button>
            </div>
          </div>
        ) : (
          <>
            <ScrollArea ref={scroller} outerClassName="flex-1 min-h-0" className="py-3">
              {msgs.hasNextPage && <LoadMore onReach={() => !msgs.isFetchingNextPage && void msgs.fetchNextPage()} />}
              {!msgs.isPending && list.length === 0 ? (
                <div className="flex flex-col items-center py-16 text-center">
                  <span className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-text-muted">
                    <NamedIcon name={board.icon} className="size-5" />
                  </span>
                  <p className="mt-3 text-[15px] font-semibold">{board.name}</p>
                  <p className="mt-1 text-[13px] text-text-subtle">{canWrite ? '첫 메시지를 남겨 보세요.' : '아직 대화가 없어요.'}</p>
                </div>
              ) : (
                list.map((m, i) => {
                  const before = list[i - 1];
                  const newDay = !before || new Date(before.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                  const cont = !newDay && joined(before, m);
                  const quote = m.replyTo ? byId.get(m.replyTo) : undefined;
                  return (
                    <Fragment key={m.id}>
                      {newDay && (
                        <div className="flex items-center gap-3 py-3 text-[11.5px] text-text-subtle">
                          <span className="h-px flex-1 bg-border" />
                          {dayLabel(m.createdAt)}
                          <span className="h-px flex-1 bg-border" />
                        </div>
                      )}
                      <div
                        data-msg={m.id}
                        // 옆 여백 없이 날짜 줄과 같은 선에서 시작 (눌렀을 때 바탕만 바깥으로 살짝)
                        className={cn(
                          'group -mx-2 rounded-xl px-2 transition-colors hover:bg-surface-2/40',
                          cont ? 'py-0.5' : 'pt-2 pb-0.5',
                          menuFor?.id === m.id && 'bg-surface-2/60',
                        )}
                      >
                        {m.replyTo && (
                          <button
                            type="button"
                            onClick={() => m.replyTo && jump(m.replyTo)}
                            className="mb-0.5 ml-11 flex max-w-[calc(100%-2.75rem)] items-center gap-1.5 text-left text-[12px] text-text-subtle hover:text-text-muted"
                          >
                            <Reply className="size-3 shrink-0 -scale-x-100" />
                            <span className="shrink-0 font-medium">{quote?.author.name ?? '원래 메시지'}</span>
                            <span className="min-w-0 truncate">{quote ? (quote.deleted ? '지워진 메시지' : quote.body || '(사진)') : ''}</span>
                          </button>
                        )}
                        <div className="flex gap-2.5">
                          <span className="w-9 shrink-0">
                            {!cont &&
                              (m.author.handle ? (
                                <Link to={profileHref(m.author.handle)} aria-label={`${m.author.name} 프로필`}>
                                  <UserAvatar userId={m.author.id} name={m.author.name} url={m.author.avatarUrl} className="size-9 text-[13px]" />
                                </Link>
                              ) : (
                                <UserAvatar userId={m.author.id} name={m.author.name} url={null} className="size-9 text-[13px]" />
                              ))}
                          </span>
                          <div className="min-w-0 flex-1">
                            {!cont && (
                              <p className="flex items-baseline gap-2">
                                <NameTag userId={m.author.id} name={m.author.name} className="text-[13.5px] font-semibold" />
                                <PersonBadges person={people.get(m.author.id)} classes={classes} />
                                <span className="shrink-0 text-[11px] text-text-subtle tabular-nums">{timeLabel(m.createdAt)}</span>
                              </p>
                            )}
                            <div className="text-[14.5px] leading-6">
                              {m.deleted ? (
                                <span className="text-[13px] text-text-subtle italic">지워진 메시지</span>
                              ) : m.content ? (
                                <MessageContent doc={m.content} />
                              ) : (
                                <p className="break-words whitespace-pre-wrap">{m.body}</p>
                              )}
                              {m.editedAt && !m.deleted && <span className="text-[11px] text-text-subtle">(수정됨)</span>}
                            </div>
                          </div>
                          {/* 오른쪽 ⋯ : 답장 · 복사 · 지우기 (휴대폰에서도 쓰게 늘 보임, 올리면 진하게) */}
                          {!m.deleted && (
                            <button
                              type="button"
                              aria-label="메시지 메뉴"
                              aria-haspopup="menu"
                              aria-expanded={menuFor?.id === m.id}
                              onClick={(e) => {
                                menuRef.current = e.currentTarget;
                                setMenuFor((x) => (x?.id === m.id ? null : m));
                              }}
                              className={cn(
                                'grid size-7 shrink-0 place-items-center self-start rounded-md transition-colors hover:bg-surface-2 hover:text-text',
                                menuFor?.id === m.id ? 'bg-surface-2 text-text' : 'text-text-subtle/50 group-hover:text-text-subtle',
                              )}
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </Fragment>
                  );
                })
              )}
            </ScrollArea>

            {/* 작성 중: 누가 쓰고 있는지 */}
            <AnimatePresence initial={false}>
              {typing.typers.length > 0 && (
                <motion.div
                  key="typing"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="overflow-hidden"
                >
                  <p className="flex items-center gap-1.5 pb-1 text-[12px] text-text-subtle" role="status">
                    <span className="inline-flex gap-0.5">
                      {[0, 1, 2].map((i) => (
                        <motion.span
                          key={i}
                          className="size-1 rounded-full bg-text-subtle"
                          animate={{ opacity: [0.3, 1, 0.3] }}
                          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
                        />
                      ))}
                    </span>
                    <span className="truncate">
                      <span className="font-medium text-text-muted">{typing.typers[0]!.name}</span>님
                      {typing.typers.length > 1 && ` 외 ${typing.typers.length - 1}명`}이 입력 중…
                    </span>
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="-mx-3 sm:-mx-3">
              <Composer
                disabled={!canWrite}
                me={me}
                placeholder={`#${board.name} 에 메시지 보내기`}
                offText="이 채팅방은 볼 수만 있어요."
                upload={(f) => uploadPostImage(stack.id, me, f)}
                uploadFile={(f) => uploadPostFile(stack.id, me, f)}
                replying={replying ? { name: replying.author.id === me ? '나' : replying.author.name, text: replying.body || '(사진)' } : null}
                onCancelReply={() => setReplying(null)}
                editing={editing ? { id: editing.id, content: editing.content ?? textToDoc(editing.body), text: editing.body || '(사진)' } : null}
                onCancelEdit={() => setEditing(null)}
                onEdit={async (_id, body, content) => {
                  const m = editing;
                  if (!m) return;
                  setEditing(null);
                  const plain = isPlain(content);
                  try {
                    await editChat(qc, m, plain ? plainText(content) : body, plain ? null : content);
                  } catch (e) {
                    setEditing(m);
                    throw e;
                  }
                }}
                onTyping={typing.notify}
                onSend={async (body, content) => {
                  // 글자만 있으면 블록 없이 글자로만 (가볍게)
                  const plain = isPlain(content);
                  const reply = replying;
                  setReplying(null);
                  try {
                    await sendChat(qc, board.id, plain ? plainText(content) : body, plain ? null : content, reply?.id ?? null);
                  } catch (e) {
                    setReplying(reply);
                    throw e;
                  }
                }}
              />
            </div>
          </>
        )}
      </div>
      <Menu open={!!menuFor} onClose={() => setMenuFor(null)} anchor={menuRef} placement="bottom-end" width={180} label="메시지 메뉴">
        {menuFor && canWrite && menuFor.author.id === me && (
          <MenuItem
            icon={<Pencil className="size-4" />}
            onSelect={() => {
              setReplying(null);
              setEditing(menuFor);
              setMenuFor(null);
            }}
          >
            고치기
          </MenuItem>
        )}
        {menuFor && canWrite && (
          <MenuItem
            icon={<Reply className="size-4" />}
            onSelect={() => {
              setReplying(menuFor);
              setMenuFor(null);
              document.querySelector<HTMLElement>('[data-composer] .ProseMirror')?.focus();
            }}
          >
            답장
          </MenuItem>
        )}
        {menuFor?.body && (
          <MenuItem
            icon={<Copy className="size-4" />}
            onSelect={() => {
              const text = menuFor.body;
              setMenuFor(null);
              void navigator.clipboard.writeText(text).then(
                () => toast('메시지를 복사했어요'),
                () => toast('복사하지 못했어요.', 'danger'),
              );
            }}
          >
            텍스트 복사
          </MenuItem>
        )}
        {menuFor && (menuFor.author.id === me || canManage) && (
          <MenuItem
            icon={<Trash2 className="size-4" />}
            danger
            onSelect={() => {
              setRemoving(menuFor);
              setMenuFor(null);
            }}
          >
            지우기
          </MenuItem>
        )}
      </Menu>
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="메시지를 지울까요?"
        description={removing && removing.author.id !== me ? `${removing.author.name}님의 메시지를 지워요. 운영 기록에 남아요.` : '지우면 되돌릴 수 없어요.'}
        confirmLabel="지우기"
        onConfirm={async () => {
          if (removing) await deleteChat(qc, removing);
        }}
      />
    </div>
  );
}

/** 이름 옆 배지: 소유자 · 운영진 · 클래스(높은 것 2개, 클래스 색) */
function PersonBadges({ person, classes }: { person: ChatPerson | undefined; classes: StackClass[] }) {
  if (!person) return null;
  const mine = classes.filter((c) => person.classes.includes(c.id)).slice(0, 2);
  return (
    <span className="flex min-w-0 shrink items-center gap-1 overflow-hidden">
      {person.role === 'owner' && (
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-warning/15 px-1.5 py-px text-[10.5px] font-semibold text-warning">
          <Crown className="size-3" />
          소유자
        </span>
      )}
      {person.role === 'admin' && (
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-accent-soft px-1.5 py-px text-[10.5px] font-semibold text-accent">
          <ShieldCheck className="size-3" />
          운영진
        </span>
      )}
      {mine.map((c) => (
        <span
          key={c.id}
          className="inline-flex min-w-0 items-center gap-1 rounded-md border border-border px-1.5 py-px text-[10.5px] font-medium text-text-muted"
        >
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: c.color }} />
          <span className="truncate">{c.name}</span>
        </span>
      ))}
    </span>
  );
}
