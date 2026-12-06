import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowLeft, Bookmark, EyeOff, Eye, FileX, Flag, Heart, Link2, Megaphone, MessageSquare, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import { ReportDialog } from '@/features/reports/ReportDialog';
import { moderate } from '@/features/reports/api';
import { useEffect, useMemo, useRef, useState } from 'react';
import { markPostNotificationsRead } from '@/features/notifications/api';
import { Link, useNavigate, useParams } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Pop } from '@/components/ui/Swap';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { useBoards } from '@/features/stacks/boards/api';
import { useCan, useMyStatus } from '@/features/stacks/members/api';
import { useStack } from '@/features/stacks/queries';
import type { StackSummary } from '@/features/stacks/types';
import { useSignals } from '@/features/widgets/links';
import { compact } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { deletePost, dropFromLists, postKey, postsKey, setPostNotice, togglePostLike, usePost, usePostsRealtime, useRecordView, type Post } from './api';
import { PageNotice } from './PageNotice';
import { PostContent } from './PostContent';
import { PollPostContext } from './editor/blocks/Poll';
import { SaveButton } from '@/features/bookmarks/SaveButton';
import { sharePost, ShareButton } from './ShareButton';
import { toggleSaved, useIsSaved } from '@/features/bookmarks/api';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { IconButton } from '@/components/ui/IconButton';
import { findPrefix, PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { CommentsSection } from '@/features/comments/CommentsSection';
import { profileHref } from '@/features/profile/publicProfile';
import { useStackTitle } from '@/hooks/usePageTitle';

const two = (n: number) => String(n).padStart(2, '0');
const fullDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}. ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** 글 보기 (/s/:slug/p/:postId) */
export function PostPage() {
  const { stackSlug, postId } = useParams();
  const { data: stack, isPending } = useStack(stackSlug);
  const post = usePost(postId);
  useRecordView(post.data ? post.data.id : undefined);
  // 글을 열면 이 글의 내 알림(댓글 · 답글 · 좋아요 · 공지)을 읽음으로
  const qc = useQueryClient();
  const uid = useUserId();
  const openedId = post.data?.id;
  useEffect(() => {
    if (uid && openedId) void markPostNotificationsRead(qc, uid, openedId);
  }, [uid, openedId, qc]);
  usePostsRealtime(stack?.id);
  useStackTitle(stack?.name, post.data?.title);

  if (isPending) return null;
  if (!stack || stack.deletionScheduledFor) return <NotFoundPage />;
  if (post.isPending) return null;
  if (!post.data || post.data.stackId !== stack.id)
    return (
      <PageNotice
        icon={<FileX className="size-5" />}
        title="글을 볼 수 없어요"
        action={
          <Link to={`/s/${stack.slug}`} className="inline-flex h-9 items-center rounded-lg border border-border-strong px-4 text-sm hover:bg-surface-2">
            목록으로
          </Link>
        }
      >
        지워졌거나, 읽을 수 있는 사람이 정해진 게시판의 글이에요.
      </PageNotice>
    );
  return <Article stack={stack} post={post.data} />;
}

const rise = (i: number) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { ...spring.smooth, delay: 0.03 + i * 0.04 } });

function Article({ stack, post }: { stack: StackSummary; post: Post }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const uid = useUserId();
  const can = useCan(stack.id);
  const board = useBoards(stack.id).data?.boards.find((b) => b.id === post.boardId);
  const prefix = findPrefix(board ? [board] : [], post.boardId, post.prefixId);
  const mine = !!uid && post.author.id === uid;
  const canDelete = mine || can('manage_boards');
  const canPin = can('manage_boards');
  // 머리 버튼 수 (4개 이상이면 좁은 화면에서 '⋯' 로)
  const many = [!!uid && !mine, canPin, true, true, mine, canDelete].filter(Boolean).length > 3;
  const [confirm, setConfirm] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [reporting, setReporting] = useState(false);
  // 가린 글 되돌리기 (게시판 관리 권한)
  const unhide = async () => {
    try {
      await moderate(qc, 'post', post.id, 'unhide');
      patch({ hiddenAt: null });
      void qc.invalidateQueries({ queryKey: postsKey(stack.id) });
      toast('글을 다시 보이게 했어요.', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    }
  };
  // 글 캐시 고치기 (좋아요 · 공지를 바로 보이게)
  const patch = (p: Partial<Post>) => qc.setQueryData<Post | null>([...postKey(post.id), uid], (d) => (d ? { ...d, ...p } : d));
  const togglePin = async () => {
    if (pinning) return;
    setPinning(true);
    const next = !post.notice;
    patch({ notice: next });
    try {
      await setPostNotice(post.id, next);
      void qc.invalidateQueries({ queryKey: postsKey(stack.id) });
      toast(next ? '공지로 고정했어요. 목록 맨 위에 보여요.' : '공지에서 내렸어요.', 'success');
    } catch (e) {
      patch({ notice: !next });
      toast((e as Error).message, 'danger');
    } finally {
      setPinning(false);
    }
  };
  const [deleting, setDeleting] = useState(false);

  // 게시판 이름을 누르면 Stack 첫 화면에서 그 게시판 (StackPickNavigator 가 첫 화면으로)
  const openBoard = () => useSignals.getState().setBoard(`${stack.id}:boards`, post.boardId);
  const remove = async () => {
    setDeleting(true);
    try {
      await deletePost(post.id);
      dropFromLists(qc, stack.id, post.id);
      qc.removeQueries({ queryKey: postKey(post.id) });
      toast('글을 지웠어요.', 'success');
      navigate(`/s/${stack.slug}`, { replace: true });
    } catch (e) {
      toast((e as Error).message, 'danger');
      setDeleting(false);
    }
  };

  return (
    <article className="@container mx-auto w-full max-w-[820px] px-5 pt-5 pb-32 sm:px-10 lg:px-16 lg:pt-8">
      <motion.div {...rise(0)} className="flex items-center gap-1">
        <Tooltip label="목록으로" side="bottom">
          <button
            type="button"
            aria-label="목록으로"
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(`/s/${stack.slug}`))}
            className="-ml-2 grid size-8 place-items-center rounded-lg text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
          >
            <ArrowLeft className="size-4" />
          </button>
        </Tooltip>
        {board && (
          <button
            type="button"
            onClick={openBoard}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <NamedIcon name={board.icon} className="size-3.5" />
            {board.name}
          </button>
        )}
      </motion.div>

      {/* 말머리는 제목 위 한 줄 (제목은 왼쪽 끝부터) */}
      <motion.div {...rise(1)} className="mt-3">
        {(prefix || post.notice) && (
          <div className="mb-2 flex items-center gap-1.5">
            <Pop show={post.notice} className="inline-flex">
              <span className="inline-flex h-6 items-center gap-1 rounded-md bg-accent px-2 text-[12px] font-semibold text-on-accent">
                <Megaphone className="size-3.5" />
                공지
              </span>
            </Pop>
            <PrefixChip prefix={prefix} size="md" />
          </div>
        )}
        <h1 className="text-[28px] leading-tight font-bold tracking-tight break-keep sm:text-[32px]">{post.title}</h1>
      </motion.div>

      <motion.div {...rise(2)} className="mt-4 flex items-center gap-3 border-b border-border pb-5">
        {post.author.handle ? (
          <Link to={profileHref(post.author.handle)} aria-label={`${post.author.displayName} 프로필`} className="shrink-0 rounded-full">
            <UserAvatar userId={post.author.id} name={post.author.displayName} url={post.author.avatarUrl} className="size-9 text-[14px]" />
          </Link>
        ) : (
          <UserAvatar userId={post.author.id} name={post.author.displayName} url={post.author.avatarUrl} className="size-9 text-[14px]" />
        )}
        <div className="min-w-0 flex-1">
          {post.author.handle ? (
            <Link to={profileHref(post.author.handle)} className="flex min-w-0 text-[14px] font-medium hover:underline">
              <NameTag userId={post.author.id} name={post.author.displayName} title />
            </Link>
          ) : (
            <p className="flex min-w-0 text-[14px] font-medium">
              <NameTag userId={post.author.id} name={post.author.displayName} title />
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-2.5 text-[12px] text-text-subtle tabular-nums">
            <span>{fullDate(post.createdAt)}</span>
            {post.editedAt && <span>고침</span>}
            <span className="inline-flex items-center gap-1">
              <Eye className="size-3" />
              {compact(post.views)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-3" />
              {compact(post.comments)}
            </span>
          </p>
        </div>
        {/* 버튼이 많은데 자리가 좁으면(휴대폰) '⋯' 하나로 묶음 */}
        {many && (
          <div className="shrink-0 @md:hidden">
            <PostMenu
              slug={stack.slug}
              post={post}
              uid={uid}
              mine={mine}
              canPin={canPin}
              canDelete={canDelete}
              onPin={() => void togglePin()}
              onDelete={() => setConfirm(true)}
              onReport={() => setReporting(true)}
            />
          </div>
        )}
        <div className={cn('shrink-0 items-center gap-1', many ? 'hidden @md:flex' : 'flex')}>
        {!!uid && !mine && (
          <Tooltip label="신고" side="bottom">
            <button
              type="button"
              aria-label="글 신고"
              onClick={() => setReporting(true)}
              className="grid size-8 place-items-center rounded-lg text-text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <Flag className="size-4" />
            </button>
          </Tooltip>
        )}
        {canPin && (
          <Tooltip label={post.notice ? '공지에서 내리기' : '공지로 고정'} side="bottom">
            <button
              type="button"
              aria-label={post.notice ? '공지에서 내리기' : '공지로 고정'}
              aria-pressed={post.notice}
              onClick={() => void togglePin()}
              disabled={pinning}
              className={cn(
                'grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface-2',
                post.notice ? 'text-accent' : 'text-text-subtle hover:text-text',
              )}
            >
              {post.notice ? <PinOff className="size-4" /> : <Pin className="size-4" />}
            </button>
          </Tooltip>
        )}
        <ShareButton slug={stack.slug} postId={post.id} title={post.title} />
        <SaveButton postId={post.id} />
        {mine && (
          <Tooltip label="고치기" side="bottom">
            <Link
              to={`/s/${stack.slug}/write/${post.id}`}
              aria-label="글 고치기"
              className="grid size-8 place-items-center rounded-lg text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
            >
              <Pencil className="size-4" />
            </Link>
          </Tooltip>
        )}
        {canDelete && (
          <Tooltip label="지우기" side="bottom">
            <button
              type="button"
              aria-label="글 지우기"
              onClick={() => setConfirm(true)}
              className="grid size-8 place-items-center rounded-lg text-text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <Trash2 className="size-4" />
            </button>
          </Tooltip>
        )}
        </div>
      </motion.div>

      {/* 운영진이 가린 글: 작성자 · 운영진에게만 보이며 안내 */}
      {post.hiddenAt && (
        <motion.div {...rise(3)} className="mt-5 flex items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-3 text-[13px]">
          <EyeOff className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1 text-text-muted">운영진이 가린 글이에요. 작성자와 운영진에게만 보여요.</span>
          {canPin && (
            <button
              type="button"
              onClick={() => void unhide()}
              className="h-7 shrink-0 rounded-md px-2 text-[12px] font-medium text-text transition-colors hover:bg-surface-2"
            >
              다시 보이게
            </button>
          )}
        </motion.div>
      )}

      <motion.div {...rise(3)} className="mt-6">
        <PostBody stackId={stack.id} post={post} />
      </motion.div>

      {/* 좋아요 · 저장 · 공유 */}
      <motion.div {...rise(4)} className="mt-10 flex justify-center gap-2">
        <LikeButton stack={stack} post={post} onPatch={patch} />
        <SaveButton postId={post.id} variant="pill" />
        <ShareButton slug={stack.slug} postId={post.id} title={post.title} variant="pill" />
      </motion.div>

      {/* 댓글 */}
      <motion.div {...rise(4)}>
        <CommentsSection stackId={stack.id} postId={post.id} postAuthorId={post.author.id} total={post.comments} />
      </motion.div>

      <ReportDialog open={reporting} onClose={() => setReporting(false)} type="post" target={post.id} />
      <Dialog open={confirm} onClose={() => !deleting && setConfirm(false)} title="글을 지울까요?" description="지운 글은 되돌릴 수 없어요.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)} disabled={deleting}>
            취소
          </Button>
          <Button variant="danger" loading={deleting} onClick={() => void remove()} data-autofocus>
            지우기
          </Button>
        </div>
      </Dialog>
    </article>
  );
}

/** 글 내용 + 이 글의 투표 (가입한 멤버만 투표) */
function PostBody({ stackId, post }: { stackId: string; post: Post }) {
  const member = !!useMyStatus(stackId).data?.role;
  const poll = useMemo(() => ({ postId: post.id, canVote: member }), [post.id, member]);
  return (
    <PollPostContext.Provider value={poll}>
      <PostContent doc={post.content} />
    </PollPostContext.Provider>
  );
}

/** 글 좋아요: 누르면 바로 바뀌고(되돌릴 수 있게 기억) 서버 값으로 맞춤 */
function LikeButton({ stack, post, onPatch }: { stack: StackSummary; post: Post; onPatch: (p: Partial<Post>) => void }) {
  const uid = useUserId();
  const member = !!useMyStatus(stack.id).data?.role;
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (!uid) return toast('로그인하면 좋아요를 누를 수 있어요.');
    if (!member) return toast('Stack 에 가입하면 좋아요를 누를 수 있어요.');
    if (busy) return;
    setBusy(true);
    const before = { liked: post.liked, likes: post.likes };
    onPatch({ liked: !post.liked, likes: post.likes + (post.liked ? -1 : 1) });
    try {
      const r = await togglePostLike(post.id);
      onPatch({ liked: r.liked, likes: r.count });
    } catch (e) {
      onPatch(before);
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <motion.button
      type="button"
      aria-label={post.liked ? '좋아요 취소' : '좋아요'}
      aria-pressed={post.liked}
      onClick={() => void toggle()}
      whileTap={{ scale: 0.94 }}
      transition={spring.snappy}
      className={cn(
        'inline-flex h-11 items-center gap-2 rounded-full border px-5 text-[14px] font-medium tabular-nums transition-colors',
        post.liked ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border-strong text-text-muted hover:bg-surface-2 hover:text-text',
      )}
    >
      <motion.span className="grid" animate={{ scale: post.liked ? [1, 1.3, 1] : 1 }} transition={{ duration: 0.32 }}>
        <Heart className={cn('size-[18px]', post.liked && 'fill-current')} />
      </motion.span>
      좋아요
      <AnimatedNumber value={post.likes} />
    </motion.button>
  );
}

/** 좁은 화면의 글 머리 '⋯': 공유 · 저장 · 공지 · 고치기 · 지우기 · 신고 */
function PostMenu({
  slug,
  post,
  uid,
  mine,
  canPin,
  canDelete,
  onPin,
  onDelete,
  onReport,
}: {
  slug: string;
  post: Post;
  uid: string | null;
  mine: boolean;
  canPin: boolean;
  canDelete: boolean;
  onPin: () => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const saved = useIsSaved(post.id).data ?? false;
  const run = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  const toggleSave = async () => {
    if (!uid) return toast('로그인하면 글을 저장할 수 있어요.');
    try {
      const now = await toggleSaved(qc, uid, post.id, saved);
      toast(now ? '저장했어요. 사이드바 ‘저장한 글’에서 볼 수 있어요.' : '저장에서 뺐어요.');
    } catch (e) {
      toast((e as Error).message, 'danger');
    }
  };
  return (
    <>
      <IconButton ref={ref} aria-label="글 메뉴" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="size-8 text-text-subtle">
        <MoreHorizontal className="size-4" />
      </IconButton>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} placement="bottom-end" width={200} label="글 메뉴">
        <MenuItem icon={<Link2 className="size-4" />} onSelect={run(() => void sharePost(slug, post.id, post.title))}>
          링크 공유
        </MenuItem>
        <MenuItem icon={<Bookmark className={cn('size-4', saved && 'fill-current')} />} onSelect={run(() => void toggleSave())}>
          {saved ? '저장 취소' : '저장'}
        </MenuItem>
        {canPin && (
          <MenuItem icon={post.notice ? <PinOff className="size-4" /> : <Pin className="size-4" />} onSelect={run(onPin)}>
            {post.notice ? '공지에서 내리기' : '공지로 고정'}
          </MenuItem>
        )}
        {mine && (
          <MenuItem icon={<Pencil className="size-4" />} onSelect={run(() => navigate(`/s/${slug}/write/${post.id}`))}>
            고치기
          </MenuItem>
        )}
        {canDelete && (
          <MenuItem icon={<Trash2 className="size-4" />} danger onSelect={run(onDelete)}>
            지우기
          </MenuItem>
        )}
        {!!uid && !mine && (
          <MenuItem icon={<Flag className="size-4" />} danger onSelect={run(onReport)}>
            신고
          </MenuItem>
        )}
      </Menu>
    </>
  );
}
