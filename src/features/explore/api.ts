import { useInfiniteQuery } from '@tanstack/react-query';
import { stackLogoUrl } from '@/features/stacks/queries';
import type { StackIcon, StackSummary } from '@/features/stacks/types';
import { supabase } from '@/lib/supabase';

export type ExploreSort = 'popular' | 'active' | 'new';

export interface ExploreStack {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: StackIcon;
  joinMode: StackSummary['joinMode'];
  members: number;
  posts: number;
  lastPostAt: string | null;
  createdAt: string;
}

type Row = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_path: string | null;
  logo_color: string;
  join_mode: StackSummary['joinMode'];
  member_count: number;
  post_count: number;
  last_post_at: string | null;
  created_at: string;
};

const PAGE = 24;

/** Stack 탐색 목록 (내려가면 이어서). 삭제 예정인 Stack 은 서버에서 빠짐 */
export function useExplore(sort: ExploreSort, query: string) {
  const q = query.trim().slice(0, 40);
  return useInfiniteQuery({
    queryKey: ['explore', sort, q],
    staleTime: 60_000,
    initialPageParam: 0,
    getNextPageParam: (last: ExploreStack[], pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase
        .rpc('explore_stacks', { p_sort: sort, p_query: q, p_offset: pageParam, p_limit: PAGE })
        .abortSignal(signal);
      if (error) throw new Error('Stack 목록을 불러오지 못했어요.');
      return ((data ?? []) as Row[]).map(
        (r): ExploreStack => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          description: r.description,
          icon: { url: r.logo_path ? stackLogoUrl(r.logo_path) : undefined, color: r.logo_color },
          joinMode: r.join_mode,
          members: r.member_count,
          posts: r.post_count,
          lastPostAt: r.last_post_at,
          createdAt: r.created_at,
        }),
      );
    },
  });
}
