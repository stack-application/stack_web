import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowLeft, Eye, FileX, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { useBoards } from '@/features/stacks/boards/api';
import { useCan } from '@/features/stacks/members/api';
import { useStack } from '@/features/stacks/queries';
import type { StackSummary } from '@/features/stacks/types';
import { useSignals } from '@/features/widgets/links';
import { compact } from '@/features/widgets/posts/postsConfig';
import { spring } from '@/lib/motion';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { deletePost, dropFromLists, postKey, usePost, usePostsRealtime, useRecordView, type Post } from './api';
import { PageNotice } from './PageNotice';
import { PostContent } from './PostContent';
import { findPrefix, PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { CommentsSection } from '@/features/comments/CommentsSection';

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
  usePostsRealtime(stack?.id);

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
  const [confirm, setConfirm] = useState(false);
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
    <article className="mx-auto w-full max-w-[820px] px-5 pt-5 pb-32 sm:px-10 lg:px-16 lg:pt-8">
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
        {prefix && (
          <div className="mb-2 flex">
            <PrefixChip prefix={prefix} size="md" />
          </div>
        )}
        <h1 className="text-[28px] leading-tight font-bold tracking-tight break-keep sm:text-[32px]">{post.title}</h1>
      </motion.div>

      <motion.div {...rise(2)} className="mt-4 flex items-center gap-3 border-b border-border pb-5">
        <UserAvatar name={post.author.displayName} url={post.author.avatarUrl} className="size-9 text-[14px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{post.author.displayName}</p>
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
      </motion.div>

      <motion.div {...rise(3)} className="mt-6">
        <PostContent doc={post.content} />
      </motion.div>

      {/* 댓글 (좋아요는 다음 단계) */}
      <motion.div {...rise(4)}>
        <CommentsSection stackId={stack.id} postId={post.id} postAuthorId={post.author.id} />
      </motion.div>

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
