import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { LIST_COLUMNS, toItem, type PostListItem, type Row } from '@/features/posts/api';
import type { Prefix } from '@/features/stacks/boards/api';
import { supabase } from '@/lib/supabase';

export interface FeedItem extends PostListItem {
  stackId: string;
  board: { name: string; icon: string; prefixes: Prefix[] } | null;
}

type FeedRow = Row & { stack_id: string; board: { name: string; icon: string; prefixes: Prefix[] | null } | null };

const PAGE = 20;
export const feedKey = ['feed'] as const;

/**
 * 피드: 가입한 Stack 들의 새 글 (읽을 수 있는 게시판의 글만 — 서버 정책이 거름).
 * only 를 주면 그 Stack 글만
 */
export function useFeed(stackIds: string[], only: string | null) {
  const uid = useUserId();
  const ids = only ? [only] : stackIds;
  return useInfiniteQuery({
    queryKey: [...feedKey, uid, ids.join(',')],
    enabled: !!uid && ids.length > 0,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: FeedItem[], pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase
        .from('stack_posts')
        .select(`${LIST_COLUMNS}, stack_id, board:stack_boards!board_id(name, icon, prefixes)`)
        .in('stack_id', ids)
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<FeedRow[]>();
      if (error) throw new Error('피드를 불러오지 못했어요.');
      return data.map(
        (r): FeedItem => ({
          ...toItem(r),
          stackId: r.stack_id,
          board: r.board ? { name: r.board.name, icon: r.board.icon, prefixes: r.board.prefixes ?? [] } : null,
        }),
      );
    },
  });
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
