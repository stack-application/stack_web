import { useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, CornerDownRight, Ellipsis, EyeOff, Flag, MessageSquare, Pencil, SmilePlus, ThumbsUp, Trash2 } from 'lucide-react';
import { moderate } from '@/features/reports/api';
import { ReportDialog } from '@/features/reports/ReportDialog';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Collapse } from '@/components/ui/Collapse';
import { Dialog } from '@/components/ui/Dialog';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { postKey, postsKey } from '@/features/posts/api';
import { EMPTY_DOC, summarize } from '@/features/posts/editor/extensions';
import { PostEditor } from '@/features/posts/editor/PostEditor';
import { PostContent } from '@/features/posts/PostContent';
import { useCan, useMyStatus } from '@/features/stacks/members/api';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { addComment, COMMENT_REACTIONS, commentsKey, deleteComment, editComment, toggleCommentLike, toggleCommentReaction, useComments, useCommentsRealtime, type Comment, type CommentOrder, type CommentsData, type Thread } from './api';
import { LoadMore } from '@/components/ui/LoadMore';
import { profileHref } from '@/features/profile/publicProfile';

interface Ctx {
  stackId: string;
  postId: string;
  postAuthorId: string;
  uid: string | null;
  canWrite: boolean;
  canManage: boolean;
}

/**
 * 글 아래 댓글.
 * - 맨 위 댓글 아래 답글이 줄기로 이어짐 (아바타에서 내려오는 선 · 둥글게 꺾여 답글로). 선을 누르면 그 줄기가 접힘
 * - 쓰기는 블록 에디터 (글 · 목록 · 인용 · 코드 · 사진 · 기본 서식 · 링크). Ctrl+Enter 로 등록
 */
export function CommentsSection({ stackId, postId, postAuthorId, total = 0 }: { stackId: string; postId: string; postAuthorId: string; total?: number }) {
  const uid = useUserId();
  const member = !!useMyStatus(stackId).data?.role;
  const can = useCan(stackId);
  const [order, setOrder] = useState<CommentOrder>('old');
  const comments = useComments(postId, order);
  const { isPending } = comments;
  useCommentsRealtime(postId);
  const ctx: Ctx = { stackId, postId, postAuthorId, uid, canWrite: !!uid && member, canManage: can('manage_boards') };

  // 등록순 · 최신순 · 인기순(좋아요 → 답글 → 먼저 단 것)은 서버에서 정렬해 30개씩. 답글은 늘 등록순
  const sorted = comments.data?.pages.flatMap((p) => p.threads) ?? [];
  const list = sorted;
  const loaded = list.reduce((n, t) => n + (t.root.deleted ? 0 : 1) + t.replies.length, 0);
  // 다 불러왔으면 센 값, 아직이면 글에 적힌 댓글 수(더 큰 쪽)
  const count = comments.hasNextPage ? Math.max(total, loaded) : loaded;

  return (
    <section aria-label="댓글" className="mt-12 border-t border-border pt-6">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-[16px] font-semibold tracking-tight">
          댓글 <AnimatedNumber value={count} className="text-text-muted tabular-nums" />
        </h2>
        {(list.length > 1 || comments.hasNextPage) && (
          <SegmentedControl
            label="댓글 순서"
            value={order}
            onChange={setOrder}
            segments={[
              { value: 'old', label: '등록순' },
              { value: 'new', label: '최신순' },
              { value: 'top', label: '인기순' },
            ]}
            className="ml-auto"
          />
        )}
      </div>

      <Composer ctx={ctx} parentId={null} replyTo={null} />

      <Swap id={isPending ? 'loading' : list.length ? 'list' : 'empty'}>
        {isPending ? (
          <div className="h-24" aria-busy />
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-center">
            <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
              <MessageSquare className="size-4" />
            </span>
            <p className="mt-3 text-[14px] font-medium text-text-muted">아직 댓글이 없어요</p>
            <p className="mt-1 text-[13px] text-text-subtle">첫 댓글을 남겨 보세요.</p>
          </div>
        ) : (
          <ul className="mt-2">
            <AnimatePresence initial={false}>
              {sorted.map((t) => (
                <motion.li
                  key={t.root.id}
                  layout="position"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                >
                  <ThreadView ctx={ctx} thread={t} />
                </motion.li>
              ))}
            </AnimatePresence>
            {/* 내려가면 이어서 */}
            {comments.hasNextPage && (
              <li>
                <LoadMore onReach={() => !comments.isFetchingNextPage && void comments.fetchNextPage()} />
              </li>
            )}
          </ul>
        )}
      </Swap>
    </section>
  );
}

/** 줄기 하나: 맨 위 댓글 + 답글들 + (답글 쓰는 중이면) 답글 칸 */
function ThreadView({ ctx, thread }: { ctx: Ctx; thread: Thread }) {
  const { root, replies } = thread;
  const [open, setOpen] = useState(true);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [hover, setHover] = useState(false);
  const toggle = () => setOpen((v) => !v);
  const startReply = (c: Comment) => {
    setOpen(true);
    setReplyTo(c);
  };
  const tail = replies.length > 0 || !!replyTo;
  const line = { hover, setHover, toggle };

  return (
    <div className="relative">
      <CommentRow ctx={ctx} c={root} size="root" onReply={startReply} line={tail && open ? line : null} />

      {/* 접혀 있으면 "답글 N개" */}
      <AnimatePresence initial={false}>
        {!open && replies.length > 0 && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mb-2 ml-12 inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-accent transition-colors hover:bg-accent-soft"
            >
              <ChevronDown className="size-4" />
              답글 {replies.length}개
            </button>
          </Collapse>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {open && tail && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <ul>
              <AnimatePresence initial={false}>
                {replies.map((r, i) => (
                  <motion.li
                    key={r.id}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={spring.smooth}
                    className="overflow-hidden"
                  >
                    <Branch last={i === replies.length - 1 && !replyTo} line={line}>
                      <CommentRow ctx={ctx} c={r} size="reply" onReply={startReply} line={null} />
                    </Branch>
                  </motion.li>
                ))}
              </AnimatePresence>
              <AnimatePresence initial={false}>
                {replyTo && (
                  <motion.li
                    key="composer"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={spring.smooth}
                    className="overflow-hidden"
                  >
                    <Branch last line={line}>
                      <div className="pt-3 pb-2">
                        <Composer ctx={ctx} parentId={root.id} replyTo={replyTo} onDone={() => setReplyTo(null)} small autoFocus />
                      </div>
                    </Branch>
                  </motion.li>
                )}
              </AnimatePresence>
            </ul>
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  );
}

type Line = { hover: boolean; setHover: (v: boolean) => void; toggle: () => void };
/** 줄기 선 공통 모양 (누르면 접힘, 올리면 줄기 전체가 진해짐) */
const lineClass = (hover: boolean) => cn('transition-colors duration-150', hover ? 'border-text-subtle' : 'border-border-strong');
const lineProps = (line: Line) => ({
  type: 'button' as const,
  'aria-label': '답글 접기',
  onClick: line.toggle,
  onPointerEnter: () => line.setHover(true),
  onPointerLeave: () => line.setHover(false),
});

/** 답글 한 칸 왼쪽: 위에서 내려온 선이 둥글게 꺾여 답글 아바타로. 마지막이 아니면 아래로 이어짐 */
function Branch({ last, line, children }: { last: boolean; line: Line; children: ReactNode }) {
  return (
    <div className="relative pl-12">
      {/* 아래로 이어지는 선 */}
      {!last && (
        <button {...lineProps(line)} className="absolute top-0 bottom-0 left-[10px] w-4 cursor-pointer">
          <span className={cn('absolute inset-y-0 left-[7px] border-l-2', lineClass(line.hover))} />
        </button>
      )}
      {/* 꺾이는 선 (답글 아바타 가운데 높이까지) */}
      <button {...lineProps(line)} className="absolute top-0 left-[10px] h-[30px] w-[30px] cursor-pointer">
        <span className={cn('absolute top-0 left-[7px] h-[26px] w-[23px] rounded-bl-[14px] border-b-2 border-l-2', lineClass(line.hover))} />
      </button>
      {children}
    </div>
  );
}

function CommentRow({
  ctx,
  c,
  size,
  onReply,
  line,
}: {
  ctx: Ctx;
  c: Comment;
  size: 'root' | 'reply';
  onReply: (c: Comment) => void;
  /** 맨 위 댓글: 아래 답글로 이어지는 선 (답글이 펼쳐져 있을 때) */
  line: Line | null;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const mine = !!ctx.uid && c.author?.id === ctx.uid;
  const name = c.author?.displayName ?? '(탈퇴한 사용자)';

  const remove = async () => {
    setBusy(true);
    try {
      await deleteComment(c.id);
      await refresh(qc, ctx);
      setConfirm(false);
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('relative flex gap-3', size === 'root' ? 'py-3' : 'pt-3 pb-1')}>
      {/* 맨 위 댓글 아바타에서 내려가는 선 */}
      {line && (
        <button {...lineProps(line)} className="absolute top-[52px] bottom-0 left-[10px] w-4 cursor-pointer">
          <span className={cn('absolute inset-y-0 left-[7px] border-l-2', lineClass(line.hover))} />
        </button>
      )}
      <UserAvatar
        name={c.deleted ? '?' : name}
        url={c.deleted ? null : (c.author?.avatarUrl ?? null)}
        className={cn('relative', size === 'root' ? 'size-9 text-[14px]' : 'size-7 text-[12px]', c.deleted && 'opacity-50')}
      />
      <div className="min-w-0 flex-1">
        {c.deleted ? (
          <p className="pt-2 text-[14px] text-text-subtle">지워진 댓글이에요</p>
        ) : c.hidden ? (
          <div className="flex items-center gap-2 pt-2 text-[14px] text-text-subtle">
            <EyeOff className="size-3.5" />
            운영진이 가린 댓글이에요
            {ctx.canManage && (
              <button
                type="button"
                onClick={() =>
                  moderate(qc, 'comment', c.id, 'unhide')
                    .then(() => refresh(qc, ctx))
                    .catch((e: Error) => toast(e.message, 'danger'))
                }
                className="h-6 rounded-md px-1.5 text-[12px] font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
              >
                다시 보이게
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5">
              {c.author?.handle ? (
                <Link to={profileHref(c.author.handle)} className="font-semibold hover:underline">
                  {name}
                </Link>
              ) : (
                <span className="font-semibold">{name}</span>
              )}
              {c.author?.id === ctx.postAuthorId && <span className="rounded bg-accent-soft px-1.5 text-[11px] font-medium text-accent">글쓴이</span>}
              {c.replyToUser && (
                <span className="inline-flex items-center gap-0.5 text-accent">
                  <CornerDownRight className="size-3" />@{c.replyToUser.displayName}
                </span>
              )}
              <span className="text-text-subtle tabular-nums">{formatPostDate(c.createdAt, 'relative')}</span>
              {c.editedAt && <span className="text-text-subtle">(수정됨)</span>}
            </div>
            <Swap id={editing ? 'edit' : 'view'}>
              {editing ? (
                <div className="mt-2">
                  <EditBox ctx={ctx} c={c} onDone={() => setEditing(false)} />
                </div>
              ) : (
                <div className="mt-0.5">
                  <PostContent doc={c.content} variant="comment" />
                </div>
              )}
            </Swap>
            {!editing && (
              <div className="-ml-2 flex items-center gap-0.5 pt-0.5">
                <LikeButton ctx={ctx} c={c} />
                <Reactions ctx={ctx} c={c} />
                {ctx.canWrite && (
                  <button
                    type="button"
                    onClick={() => onReply(c)}
                    className="h-7 rounded-full px-2 text-[12px] font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
                  >
                    답글
                  </button>
                )}
                {!!ctx.uid && (
                  <>
                    <button
                      ref={moreRef}
                      type="button"
                      aria-label="댓글 메뉴"
                      onClick={() => setMenuOpen((v) => !v)}
                      className="grid size-7 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                    >
                      <Ellipsis className="size-4" />
                    </button>
                    <Menu open={menuOpen} onClose={() => setMenuOpen(false)} anchor={moreRef} label="댓글 메뉴" width={160}>
                      {mine && (
                        <MenuItem
                          icon={<Pencil className="size-4" />}
                          onSelect={() => {
                            setMenuOpen(false);
                            setEditing(true);
                          }}
                        >
                          고치기
                        </MenuItem>
                      )}
                      {!mine && (
                        <MenuItem
                          icon={<Flag className="size-4" />}
                          onSelect={() => {
                            setMenuOpen(false);
                            setReporting(true);
                          }}
                        >
                          신고
                        </MenuItem>
                      )}
                      {ctx.canManage && !mine && (
                        <MenuItem
                          icon={<EyeOff className="size-4" />}
                          onSelect={() => {
                            setMenuOpen(false);
                            moderate(qc, 'comment', c.id, 'hide')
                              .then(() => refresh(qc, ctx))
                              .then(() => toast('댓글을 가렸어요. 되돌릴 수 있어요.', 'success'))
                              .catch((e: Error) => toast(e.message, 'danger'));
                          }}
                        >
                          가리기
                        </MenuItem>
                      )}
                      {(mine || ctx.canManage) && (
                        <MenuItem
                          icon={<Trash2 className="size-4" />}
                          danger
                          onSelect={() => {
                            setMenuOpen(false);
                            setConfirm(true);
                          }}
                        >
                          지우기
                        </MenuItem>
                      )}
                    </Menu>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <ReportDialog open={reporting} onClose={() => setReporting(false)} type="comment" target={c.id} />
      <Dialog
        open={confirm}
        onClose={() => !busy && setConfirm(false)}
        title="댓글을 지울까요?"
        description={size === 'root' && c.replyCount > 0 ? '답글은 남고, 이 댓글은 "지워진 댓글" 로 보여요.' : '지운 댓글은 되돌릴 수 없어요.'}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
            취소
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void remove()} data-autofocus>
            지우기
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/** 댓글 · 글 수 · 목록 새로 (실시간도 오지만 내 화면은 바로) */
async function refresh(qc: ReturnType<typeof useQueryClient>, ctx: Ctx) {
  await qc.invalidateQueries({ queryKey: commentsKey(ctx.postId) });
  void qc.invalidateQueries({ queryKey: postKey(ctx.postId) });
  void qc.invalidateQueries({ queryKey: postsKey(ctx.stackId) });
}

const isEmpty = (doc: JSONContent) => {
  const { excerpt, hasImage } = summarize(doc);
  return !excerpt && !hasImage;
};

/** 댓글 · 답글 쓰는 칸 */
function Composer({
  ctx,
  parentId,
  replyTo,
  onDone,
  small = false,
  autoFocus = false,
}: {
  ctx: Ctx;
  parentId: string | null;
  replyTo: Comment | null;
  onDone?: () => void;
  small?: boolean;
  autoFocus?: boolean;
}) {
  const qc = useQueryClient();
  const me = useMe().data;
  const doc = useRef<JSONContent>(EMPTY_DOC);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  if (!ctx.uid || !ctx.canWrite) {
    if (parentId) return null;
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-[13px] text-text-muted">
        {!ctx.uid ? (
          <>
            <span className="flex-1">로그인하면 댓글을 달 수 있어요.</span>
            <Link to="/login" className="font-medium text-accent hover:underline">
              로그인
            </Link>
          </>
        ) : (
          <span className="flex-1">이 Stack 에 가입하면 댓글을 달 수 있어요.</span>
        )}
      </div>
    );
  }

  const submit = async () => {
    if (busy) return;
    if (isEmpty(doc.current)) return toast('내용을 써 주세요.');
    setBusy(true);
    try {
      const { excerpt, hasImage } = summarize(doc.current);
      // 답글에 답하면 같은 줄기에, 받는 사람은 "@이름"
      await addComment({
        postId: ctx.postId,
        parentId,
        replyTo: replyTo && replyTo.id !== parentId ? replyTo.id : null,
        content: doc.current,
        excerpt,
        hasImage,
      });
      doc.current = EMPTY_DOC;
      setEmpty(true);
      setRound((n) => n + 1);
      await refresh(qc, ctx);
      onDone?.();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex gap-3">
      <UserAvatar name={me?.displayName ?? '나'} url={me?.avatarUrl ?? null} className={cn(small ? 'size-7 text-[12px]' : 'size-9 text-[14px]')} />
      <div data-editor-box className="min-w-0 flex-1 cursor-text rounded-xl border border-border bg-surface px-3.5 pt-2.5 pb-2 transition-colors focus-within:border-accent">
        {replyTo && replyTo.id !== parentId && <p className="mb-1 text-[12px] text-accent">@{replyTo.author?.displayName ?? '(탈퇴한 사용자)'} 님에게 답글</p>}
        <PostEditor
          key={round}
          variant="comment"
          stackId={ctx.stackId}
          uid={ctx.uid}
          initial={EMPTY_DOC}
          placeholder={replyTo ? '답글을 남겨 보세요' : "댓글을 남겨 보세요 ('/' 로 사진 · 목록)"}
          autoFocus={autoFocus}
          onSubmit={() => void submit()}
          onChange={(d) => {
            doc.current = d;
            setEmpty(isEmpty(d));
          }}
        />
        <div className="mt-1.5 flex items-center justify-end gap-1.5">
          {onDone && (
            <Button variant="ghost" onClick={onDone} className="h-8 px-3 text-[13px]">
              취소
            </Button>
          )}
          <Button variant="primary" loading={busy} disabled={empty} onClick={() => void submit()} className="h-8 px-3.5 text-[13px]">
            {replyTo ? '답글' : '등록'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** 고치기 */
function EditBox({ ctx, c, onDone }: { ctx: Ctx; c: Comment; onDone: () => void }) {
  const qc = useQueryClient();
  const doc = useRef<JSONContent>(c.content);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (isEmpty(doc.current)) return toast('내용을 써 주세요.');
    setBusy(true);
    try {
      const { excerpt, hasImage } = summarize(doc.current);
      await editComment(c.id, doc.current, excerpt, hasImage);
      await refresh(qc, ctx);
      onDone();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-editor-box className="cursor-text rounded-xl border border-accent bg-surface px-3.5 pt-2.5 pb-2">
      <PostEditor
        variant="comment"
        stackId={ctx.stackId}
        uid={ctx.uid!}
        initial={c.content}
        autoFocus
        onSubmit={() => void save()}
        onChange={(d) => (doc.current = d)}
      />
      <div className="mt-1.5 flex justify-end gap-1.5">
        <Button variant="ghost" onClick={onDone} className="h-8 px-3 text-[13px]">
          취소
        </Button>
        <Button variant="primary" loading={busy} onClick={() => void save()} className="h-8 px-3.5 text-[13px]">
          저장
        </Button>
      </div>
    </div>
  );
}

/** 댓글 하나를 고침 (목록 캐시에서) */
function patchComment(qc: ReturnType<typeof useQueryClient>, postId: string, id: string, patch: Partial<Comment>) {
  qc.setQueriesData<CommentsData>({ queryKey: commentsKey(postId) }, (d) =>
    d
      ? {
          ...d,
          pages: d.pages.map((p) => ({
            ...p,
            threads: p.threads.map((t: Thread) => ({
              root: t.root.id === id ? { ...t.root, ...patch } : t.root,
              replies: t.replies.map((r) => (r.id === id ? { ...r, ...patch } : r)),
            })),
          })),
        }
      : d,
  );
}

/**
 * 이모지 반응: 누른 반응은 작은 칩(이모지 · 수, 내가 누른 것은 포인트 색), 옆 버튼으로 반응 고르기.
 * 멤버가 아니면 칩만 (누를 수 없음)
 */
function Reactions({ ctx, c }: { ctx: Ctx; c: Comment }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const list = COMMENT_REACTIONS.filter((e) => (c.reactions[e] ?? 0) > 0);
  const toggle = async (emoji: string) => {
    if (!ctx.canWrite) return;
    const before = { reactions: c.reactions, myReactions: c.myReactions };
    const mine = c.myReactions.includes(emoji);
    const n = Math.max(0, (c.reactions[emoji] ?? 0) + (mine ? -1 : 1));
    const reactions = { ...c.reactions, [emoji]: n };
    if (!n) delete reactions[emoji];
    patchComment(qc, ctx.postId, c.id, { reactions, myReactions: mine ? c.myReactions.filter((x) => x !== emoji) : [...c.myReactions, emoji] });
    try {
      patchComment(qc, ctx.postId, c.id, await toggleCommentReaction(c.id, emoji));
    } catch (e) {
      patchComment(qc, ctx.postId, c.id, before);
      toast((e as Error).message, 'danger');
    }
  };
  if (c.deleted || c.hidden) return null;
  return (
    <>
      <AnimatePresence initial={false} mode="popLayout">
        {list.map((emoji) => {
          const on = c.myReactions.includes(emoji);
          return (
            <motion.button
              key={emoji}
              layout
              type="button"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={spring.snappy}
              whileTap={ctx.canWrite ? { scale: 0.92 } : undefined}
              disabled={!ctx.canWrite}
              aria-pressed={on}
              aria-label={`${emoji} ${c.reactions[emoji]}`}
              onClick={() => void toggle(emoji)}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[12px] font-medium tabular-nums transition-colors disabled:cursor-default',
                on ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border text-text-muted enabled:hover:border-border-strong',
              )}
            >
              <span className="text-[13px] leading-none">{emoji}</span>
              <AnimatedNumber value={c.reactions[emoji] ?? 0} />
            </motion.button>
          );
        })}
      </AnimatePresence>
      {ctx.canWrite && (
        <>
          <Tooltip label="반응 달기" side="top">
            <button
              ref={anchor}
              type="button"
              aria-label="반응 달기"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className={cn(
                'grid size-7 place-items-center rounded-full transition-colors hover:bg-surface-2 hover:text-text',
                open ? 'bg-surface-2 text-text' : 'text-text-subtle',
              )}
            >
              <SmilePlus className="size-3.5" />
            </button>
          </Tooltip>
          <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} label="반응 고르기" width={236} placement="top-start">
            <div className="flex items-center gap-0.5 p-1">
              {COMMENT_REACTIONS.map((e) => (
                <motion.button
                  key={e}
                  type="button"
                  whileTap={{ scale: 0.85 }}
                  transition={spring.snappy}
                  aria-label={`${e} 반응`}
                  aria-pressed={c.myReactions.includes(e)}
                  onClick={() => {
                    setOpen(false);
                    void toggle(e);
                  }}
                  className={cn('grid size-9 place-items-center rounded-lg text-[19px] transition-colors hover:bg-surface-2', c.myReactions.includes(e) && 'bg-accent-soft')}
                >
                  {e}
                </motion.button>
              ))}
            </div>
          </Popover>
        </>
      )}
    </>
  );
}

/** 좋아요: 누르면 바로 바뀌고(먼저 보여 줌) 서버 값으로 맞춤. 멤버가 아니면 개수만 */
function LikeButton({ ctx, c }: { ctx: Ctx; c: Comment }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const patch = (liked: boolean, likeCount: number) =>
    qc.setQueriesData<CommentsData>({ queryKey: commentsKey(ctx.postId) }, (d) =>
      d
        ? {
            ...d,
            pages: d.pages.map((p) => ({
              ...p,
              threads: p.threads.map((t: Thread) => ({
                root: t.root.id === c.id ? { ...t.root, liked, likeCount } : t.root,
                replies: t.replies.map((r) => (r.id === c.id ? { ...r, liked, likeCount } : r)),
              })),
            })),
          }
        : d,
    );
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    const before = { liked: c.liked, count: c.likeCount };
    patch(!c.liked, c.likeCount + (c.liked ? -1 : 1));
    try {
      const r = await toggleCommentLike(c.id);
      patch(r.liked, r.count);
    } catch (e) {
      patch(before.liked, before.count);
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  if (!ctx.canWrite && c.likeCount === 0) return null;
  return (
    <motion.button
      type="button"
      aria-label={c.liked ? '좋아요 취소' : '좋아요'}
      aria-pressed={c.liked}
      disabled={!ctx.canWrite}
      onClick={() => void toggle()}
      whileTap={{ scale: 0.92 }}
      transition={spring.snappy}
      className={cn(
        'inline-flex h-7 items-center gap-1 rounded-full px-2 text-[12px] font-medium tabular-nums transition-colors disabled:cursor-default',
        c.liked ? 'text-accent enabled:hover:bg-accent-soft' : 'text-text-muted enabled:hover:bg-surface-2 enabled:hover:text-text',
      )}
    >
      <motion.span className="grid" animate={{ scale: c.liked ? [1, 1.25, 1] : 1 }} transition={{ duration: 0.3 }}>
        <ThumbsUp className={cn('size-3.5', c.liked && 'fill-current')} />
      </motion.span>
      {c.likeCount > 0 && <AnimatedNumber value={c.likeCount} />}
    </motion.button>
  );
}
