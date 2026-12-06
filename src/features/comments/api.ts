import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { avatarOf } from '@/features/stacks/members/api';
import { supabase } from '@/lib/supabase';

export interface CommentAuthor {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
}
export interface Comment {
  id: string;
  postId: string;
  /** 맨 위 댓글 (답글일 때만) */
  parentId: string | null;
  /** 이 사람에게 답함 ("@이름") */
  replyToUser: { id: string; displayName: string } | null;
  author: CommentAuthor | null;
  content: JSONContent;
  hasImage: boolean;
  deleted: boolean;
  /** 운영진이 가린 댓글 (내용은 비어 있음) */
  hidden: boolean;
  replyCount: number;
  likeCount: number;
  /** 내가 좋아요를 눌렀는지 */
  liked: boolean;
  /** 이모지 반응 개수 (이모지 → 수) */
  reactions: Record<string, number>;
  /** 내가 누른 반응 */
  myReactions: string[];
  createdAt: string;
  editedAt: string | null;
}
/** 맨 위 댓글과 그 답글들 */
export interface Thread {
  root: Comment;
  replies: Comment[];
}

type Row = {
  id: string;
  post_id: string;
  parent_id: string | null;
  content: JSONContent;
  has_image: boolean;
  deleted: boolean;
  hidden: boolean;
  reply_count: number;
  like_count: number;
  created_at: string;
  edited_at: string | null;
  author: { id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null } | null;
  reply_user: { id: string; display_name: string } | null;
  my_like?: { user_id: string }[];
  reaction_counts: Record<string, number> | null;
  my_reactions?: { emoji: string }[];
};

const COLUMNS =
  'id, post_id, parent_id, content, has_image, deleted, hidden, reply_count, like_count, reaction_counts, created_at, edited_at, author:profiles!author_id(id, handle, display_name, avatar_url, avatar_path), reply_user:profiles!reply_to_user(id, display_name)';

const toComment = (r: Row): Comment => ({
  id: r.id,
  postId: r.post_id,
  parentId: r.parent_id,
  replyToUser: r.reply_user ? { id: r.reply_user.id, displayName: r.reply_user.display_name } : null,
  author: r.author ? { id: r.author.id, handle: r.author.handle, displayName: r.author.display_name, avatarUrl: avatarOf(r.author) } : null,
  content: r.content,
  hasImage: r.has_image,
  deleted: r.deleted,
  hidden: r.hidden,
  replyCount: r.reply_count,
  likeCount: r.like_count,
  liked: !!r.my_like?.length,
  reactions: r.reaction_counts ?? {},
  myReactions: (r.my_reactions ?? []).map((x) => x.emoji),
  createdAt: r.created_at,
  editedAt: r.edited_at,
});

export const commentsKey = (postId: string) => ['post-comments', postId] as const;

export type CommentOrder = 'old' | 'new' | 'top';
/** 한 번에 불러오는 맨 위 댓글 수 (답글은 그 댓글들 것을 모두) */
const ROOTS = 30;
export interface CommentPage {
  threads: Thread[];
  /** 더 불러올 맨 위 댓글이 있는지 */
  more: boolean;
}
export type CommentsData = InfiniteData<CommentPage, number>;

/**
 * 글의 댓글: 맨 위 댓글을 30개씩(정렬은 서버에서) + 그 답글들(늘 등록순).
 * 내려가면 이어서 불러옴 — 댓글이 아주 많은 글도 처음이 가볍게
 */
export function useComments(postId: string | undefined, order: CommentOrder) {
  const uid = useUserId();
  // 내 좋아요 (보이는 건 내 것만이라 나만 걸림). 로그인 전에는 볼 수 없으니 빼고
  const cols = uid ? `${COLUMNS}, my_like:stack_comment_likes(user_id), my_reactions:stack_comment_reactions(emoji)` : COLUMNS;
  return useInfiniteQuery({
    queryKey: [...commentsKey(postId ?? ''), uid, order],
    enabled: !!postId,
    staleTime: 15_000,
    initialPageParam: 0,
    getNextPageParam: (last: CommentPage, pages) => (last.more ? pages.length * ROOTS : undefined),
    queryFn: async ({ pageParam, signal }): Promise<CommentPage> => {
      let q = supabase.from('stack_comments').select(cols).eq('post_id', postId!).is('parent_id', null);
      q =
        order === 'new'
          ? q.order('created_at', { ascending: false })
          : order === 'top'
            ? q.order('like_count', { ascending: false }).order('reply_count', { ascending: false }).order('created_at', { ascending: true })
            : q.order('created_at', { ascending: true });
      // 하나 더 받아서 다음이 있는지 앎
      const { data, error } = await q.range(pageParam, pageParam + ROOTS).abortSignal(signal).returns<Row[]>();
      if (error) throw new Error('댓글을 불러오지 못했어요.');
      const roots = data.slice(0, ROOTS).map(toComment);
      const threads: Thread[] = roots.map((root) => ({ root, replies: [] }));
      if (roots.length) {
        const r = await supabase
          .from('stack_comments')
          .select(cols)
          .in(
            'parent_id',
            roots.map((c) => c.id),
          )
          .order('created_at', { ascending: true })
          .limit(2000)
          .abortSignal(signal)
          .returns<Row[]>();
        if (r.error) throw new Error('댓글을 불러오지 못했어요.');
        const byRoot = new Map(threads.map((t) => [t.root.id, t]));
        for (const c of r.data.map(toComment)) byRoot.get(c.parentId!)?.replies.push(c);
      }
      return { threads, more: data.length > ROOTS };
    },
  });
}

/** 다른 사람이 단 · 고친 · 지운 댓글도 바로 */
export function useCommentsRealtime(postId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!postId) return;
    const refresh = () => void qc.invalidateQueries({ queryKey: commentsKey(postId) });
    const channel = supabase
      .channel(`comments:${postId}:${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_comments', filter: `post_id=eq.${postId}` }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [postId, qc]);
}

const MESSAGES: Record<string, string> = {
  forbidden: '권한이 없어요.',
  not_member: '멤버만 댓글을 달 수 있어요.',
  too_many_reactions: '반응은 20가지까지 달 수 있어요.',
  invalid_reaction: '쓸 수 없는 반응이에요.',
  post_not_found: '지워졌거나 볼 수 없는 글이에요.',
  comment_not_found: '이미 지워진 댓글이에요.',
  invalid_comment: '댓글 내용을 확인해 주세요.',
  empty_comment: '내용을 써 주세요.',
  stack_pending_deletion: '삭제 예정인 Stack 이에요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

export async function addComment(input: {
  postId: string;
  parentId: string | null;
  replyTo: string | null;
  content: JSONContent;
  excerpt: string;
  hasImage: boolean;
}) {
  const { data, error } = await supabase.rpc('add_comment', {
    p_post: input.postId,
    p_parent: input.parentId,
    p_reply_to: input.replyTo,
    p_content: input.content,
    p_excerpt: input.excerpt,
    p_has_image: input.hasImage,
  });
  if (error) throw friendly(error);
  return data as { id: string; created_at: string };
}

export async function editComment(id: string, content: JSONContent, excerpt: string, hasImage: boolean) {
  const { error } = await supabase.rpc('edit_comment', { p_comment: id, p_content: content, p_excerpt: excerpt, p_has_image: hasImage });
  if (error) throw friendly(error);
}

export async function deleteComment(id: string) {
  const { error } = await supabase.rpc('delete_comment', { p_comment: id });
  if (error) throw friendly(error);
}

/** 좋아요 누르기 · 취소 → 바뀐 상태 */
export async function toggleCommentLike(id: string) {
  const { data, error } = await supabase.rpc('toggle_comment_like', { p_comment: id });
  if (error) throw friendly(error);
  return data as { liked: boolean; count: number };
}

/** 댓글에 쓸 수 있는 반응 (서버와 같은 목록) */
export const COMMENT_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

/** 반응 누르기 · 빼기 → 바뀐 개수 · 내가 누른 것 */
export async function toggleCommentReaction(id: string, emoji: string) {
  const { data, error } = await supabase.rpc('toggle_comment_reaction', { p_comment: id, p_emoji: emoji });
  if (error) throw friendly(error);
  const r = data as { counts: Record<string, number>; mine: string[] };
  return { reactions: r.counts ?? {}, myReactions: r.mine ?? [] };
}
