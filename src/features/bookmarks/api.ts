import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useUserId } from '@/features/auth/session';
import type { FeedItem } from '@/features/feed/api';
import { LIST_COLUMNS, toItem, type Row } from '@/features/posts/api';
import type { Prefix } from '@/features/stacks/boards/api';
import { stackLogoUrl } from '@/features/stacks/queries';
import type { StackIcon } from '@/features/stacks/types';
import { supabase } from '@/lib/supabase';

/**
 * 글 저장(북마크): 나중에 볼 글 (나만 보임).
 * 저장 · 빼기는 toggle_post_bookmark, 목록은 글 읽기 정책을 거쳐 못 읽게 된 글은 빠짐
 */
export const bookmarksKey = ['bookmarks'] as const;
const PAGE = 20;

const MESSAGES: Record<string, string> = {
  forbidden: '지금은 저장할 수 없어요.',
  post_not_found: '글을 찾을 수 없어요.',
  bookmark_limit: '저장은 2000개까지예요. 안 보는 글을 빼 주세요.',
};

/** 이 글을 저장했는지 */
export function useIsSaved(postId: string | undefined) {
  const uid = useUserId();
  return useQuery({
    queryKey: [...bookmarksKey, 'one', uid, postId],
    enabled: !!uid && !!postId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('post_bookmarks').select('post_id').eq('post_id', postId!).maybeSingle();
      if (error) throw new Error('저장 상태를 불러오지 못했어요.');
      return !!data;
    },
  });
}

/** 저장 · 빼기: 화면에 먼저, 실패하면 되돌림 → 저장했으면 true */
export async function toggleSaved(qc: ReturnType<typeof useQueryClient>, uid: string, postId: string, now: boolean) {
  const key = [...bookmarksKey, 'one', uid, postId];
  qc.setQueryData(key, !now);
  // 저장한 글 목록에서는 바로 빠지게 (다시 저장하면 새로 불러옴)
  if (now)
    qc.setQueriesData<InfiniteData<{ items: SavedItem[]; size: number }>>({ queryKey: [...bookmarksKey, 'list'] }, (d) =>
      d ? { ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.filter((x) => x.id !== postId) })) } : d,
    );
  const { data, error } = await supabase.rpc('toggle_post_bookmark', { p_post: postId });
  if (error) {
    qc.setQueryData(key, now);
    void qc.invalidateQueries({ queryKey: [...bookmarksKey, 'list'] });
    throw new Error(MESSAGES[error.message] ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  qc.setQueryData(key, !!data);
  if (data) void qc.invalidateQueries({ queryKey: [...bookmarksKey, 'list'] });
  return !!data;
}

/** 저장한 글 카드 (피드 카드와 같은 모양 + 어느 Stack 인지) */
export interface SavedItem extends FeedItem {
  stack: { slug: string; name: string; icon: StackIcon };
  savedAt: string;
}

type SavedRow = {
  created_at: string;
  post:
    | (Row & {
        stack_id: string;
        hidden_at: string | null;
        board: { name: string; icon: string; prefixes: Prefix[] | null } | null;
        my_like?: { user_id: string }[];
        stack: { slug: string; name: string; logo_path: string | null; logo_color: string; deletion_scheduled_for: string | null } | null;
      })
    | null;
};

/** 저장한 글: 최근에 저장한 것부터 20개씩 */
export function useSavedPosts() {
  const uid = useUserId();
  return useInfiniteQuery({
    queryKey: [...bookmarksKey, 'list', uid],
    enabled: !!uid,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: { items: SavedItem[]; size: number }, pages) => (last.size < PAGE ? undefined : pages.length * PAGE),
    select: (d) => ({ ...d, pages: d.pages.map((p) => p.items) }),
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase
        .from('post_bookmarks')
        .select(
          `created_at, post:stack_posts!post_id(${LIST_COLUMNS}, stack_id, hidden_at, board:stack_boards!board_id(name, icon, prefixes), my_like:stack_post_likes(user_id), stack:stacks!stack_id(slug, name, logo_path, logo_color, deletion_scheduled_for))`,
        )
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<SavedRow[]>();
      if (error) throw new Error('저장한 글을 불러오지 못했어요.');
      const items: SavedItem[] = [];
      for (const r of data) {
        const p = r.post;
        // 못 읽게 된 글 · 가린 글 · 삭제 예정 Stack 은 빼고
        if (!p || p.hidden_at || !p.stack || p.stack.deletion_scheduled_for) continue;
        items.push({
          ...toItem(p),
          stackId: p.stack_id,
          board: p.board ? { name: p.board.name, icon: p.board.icon, prefixes: p.board.prefixes ?? [] } : null,
          liked: !!p.my_like?.length,
          stack: { slug: p.stack.slug, name: p.stack.name, icon: { url: p.stack.logo_path ? stackLogoUrl(p.stack.logo_path) : undefined, color: p.stack.logo_color } },
          savedAt: r.created_at,
        });
      }
      return { items, size: data.length };
    },
  });
}
