import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { LIST_COLUMNS, togglePostLike, toItem, type PostListItem, type Row } from '@/features/posts/api';
import type { Prefix } from '@/features/stacks/boards/api';
import { supabase } from '@/lib/supabase';

export interface FeedItem extends PostListItem {
  stackId: string;
  board: { name: string; icon: string; prefixes: Prefix[] } | null;
  /** 내가 좋아요를 눌렀는지 */
  liked: boolean;
}

/** 최신: 새 글 순 · 인기: 최근 7일 글을 좋아요 · 댓글 · 조회 순 */
export type FeedSort = 'new' | 'popular';

type FeedRow = Row & { stack_id: string; board: { name: string; icon: string; prefixes: Prefix[] | null } | null; my_like?: { user_id: string }[] };

const PAGE = 20;
export const feedKey = ['feed'] as const;

/**
 * 피드: 가입한 Stack 들의 글 (읽을 수 있는 게시판의 글만 — 서버 정책이 거름. 가린 글은 뺌).
 * only 를 주면 그 Stack 글만
 */
export function useFeed(stackIds: string[], only: string | null, sort: FeedSort) {
  const uid = useUserId();
  const ids = only ? [only] : stackIds;
  return useInfiniteQuery({
    queryKey: [...feedKey, uid, ids.join(','), sort],
    enabled: !!uid && ids.length > 0,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: FeedItem[], pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      // 내 좋아요: 정책상 내 것만 보이므로 붙여서 한 번에
      let q = supabase
        .from('stack_posts')
        .select(`${LIST_COLUMNS}, stack_id, board:stack_boards!board_id(name, icon, prefixes), my_like:stack_post_likes(user_id)`)
        .in('stack_id', ids)
        .is('hidden_at', null);
      q =
        sort === 'popular'
          ? q
              .gte('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString())
              .order('like_count', { ascending: false })
              .order('comment_count', { ascending: false })
              .order('view_count', { ascending: false })
              .order('created_at', { ascending: false })
          : q.order('created_at', { ascending: false });
      const { data, error } = await q
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<FeedRow[]>();
      if (error) throw new Error('피드를 불러오지 못했어요.');
      return data.map(
        (r): FeedItem => ({
          ...toItem(r),
          stackId: r.stack_id,
          board: r.board ? { name: r.board.name, icon: r.board.icon, prefixes: r.board.prefixes ?? [] } : null,
          liked: !!r.my_like?.length,
        }),
      );
    },
  });
}

/** 피드 카드의 좋아요: 바로 바꿔 보여 주고 서버 값으로 맞춤 (실패하면 되돌림) */
export async function toggleFeedLike(qc: ReturnType<typeof useQueryClient>, p: FeedItem) {
  const patch = (liked: boolean, likes: number) =>
    qc.setQueriesData<InfiniteData<FeedItem[]>>({ queryKey: feedKey }, (d) =>
      d ? { ...d, pages: d.pages.map((page) => page.map((x) => (x.id === p.id ? { ...x, liked, likes } : x))) } : d,
    );
  patch(!p.liked, Math.max(0, p.likes + (p.liked ? -1 : 1)));
  try {
    const r = await togglePostLike(p.id);
    patch(r.liked, r.count);
  } catch (e) {
    patch(p.liked, p.likes);
    throw e;
  }
}

/** 가입한 Stack 마다 마지막 글 시각 (로고 줄의 새 글 점) */
export function useLastPosts(stackIds: string[]) {
  const ids = stackIds.slice(0, 100);
  return useQuery({
    queryKey: ['feed', 'last-posts', ids.join(',')],
    enabled: ids.length > 0,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from('stack_stats')
        .select('stack_id, last_post_at')
        .in('stack_id', ids)
        .abortSignal(signal)
        .returns<{ stack_id: string; last_post_at: string | null }[]>();
      if (error) throw new Error('새 글 정보를 불러오지 못했어요.');
      return new Map(data.map((r) => [r.stack_id, r.last_post_at]));
    },
  });
}

// ── 마지막으로 본 때 (이 기기에만): 그 뒤에 글이 올라오면 로고 줄에 점 ──
const SEEN_KEY = 'stack:feed-seen';
const readSeen = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};
/** 이 Stack 을 지금 봤다고 기록 (Stack 에 들어가거나 피드에서 골랐을 때) */
export function markStackSeen(stackId: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ ...readSeen(), [stackId]: Date.now() }));
  } catch {
    /* 저장 공간이 없으면 점만 계속 보임 */
  }
}
/** 마지막으로 본 때 (기록이 없으면 지금으로 기록 — 처음부터 점이 다 붙지 않게) */
export function seenAt(stackId: string) {
  const seen = readSeen();
  if (seen[stackId] == null) {
    markStackSeen(stackId);
    return Date.now();
  }
  return seen[stackId]!;
}

/** 가입한 Stack 에 글이 생기거나 바뀌면 피드를 새로 */
export function useFeedRealtime(stackIds: string[]) {
  const qc = useQueryClient();
  const key = stackIds.slice(0, 100).join(',');
  useEffect(() => {
    if (!key) return;
    const channel = supabase
      .channel(`feed:${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_posts', filter: `stack_id=in.(${key})` }, () => {
        void qc.invalidateQueries({ queryKey: feedKey });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [key, qc]);
}
