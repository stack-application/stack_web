import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { stackBannerUrl, stackLogoUrl } from '@/features/stacks/queries';
import type { StackIcon, StackSummary } from '@/features/stacks/types';
import { supabase } from '@/lib/supabase';

export type ExploreSort = 'popular' | 'active' | 'new';

export interface ExploreStack {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: StackIcon;
  /** 배너 주소 (없으면 null) */
  banner: string | null;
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
  banner_path: string | null;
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
          banner: r.banner_path ? stackBannerUrl(r.banner_path) : null,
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

/** 탐색에서 보는 글 한 줄 (인기 글 · Stack 최근 글) */
export interface ExplorePost {
  id: string;
  title: string;
  createdAt: string;
  likes: number;
  comments: number;
  views: number;
  stack: { id: string; slug: string; name: string; icon: StackIcon };
}

type PostRow = {
  id: string;
  stack_id: string;
  title: string;
  created_at: string;
  like_count: number;
  comment_count: number;
  view_count: number;
  stack: { id: string; slug: string; name: string; logo_path: string | null; logo_color: string; deletion_scheduled_for: string | null } | null;
};
const POST_COLUMNS = 'id, stack_id, title, created_at, like_count, comment_count, view_count, stack:stacks!stack_id(id, slug, name, logo_path, logo_color, deletion_scheduled_for)';
const toPost = (r: PostRow): ExplorePost | null =>
  r.stack && !r.stack.deletion_scheduled_for
    ? {
        id: r.id,
        title: r.title,
        createdAt: r.created_at,
        likes: r.like_count,
        comments: r.comment_count,
        views: r.view_count,
        stack: {
          id: r.stack.id,
          slug: r.stack.slug,
          name: r.stack.name,
          icon: { url: r.stack.logo_path ? stackLogoUrl(r.stack.logo_path) : undefined, color: r.stack.logo_color },
        },
      }
    : null;

/**
 * 지금 인기 글: 최근 7일 글을 좋아요 · 댓글 · 조회 순으로 (볼 수 있는 글만 — 읽기 정책이 거름).
 * 이번 주 글이 적으면 기간 없이
 */
export function usePopularPosts(limit = 6) {
  return useQuery({
    queryKey: ['explore', 'popular-posts', limit],
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const run = async (since: string | null) => {
        let q = supabase.from('stack_posts').select(POST_COLUMNS).is('hidden_at', null);
        if (since) q = q.gte('created_at', since);
        const { data, error } = await q
          .order('like_count', { ascending: false })
          .order('comment_count', { ascending: false })
          .order('view_count', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(limit * 2)
          .abortSignal(signal)
          .returns<PostRow[]>();
        if (error) throw new Error('인기 글을 불러오지 못했어요.');
        return data.map(toPost).filter((p): p is ExplorePost => !!p);
      };
      const week = await run(new Date(Date.now() - 7 * 86_400_000).toISOString());
      return (week.length >= 3 ? week : await run(null)).slice(0, limit);
    },
  });
}

/** Stack 마다 최근 글 제목 (카드에 두 개씩). 한 번에 모아서 받음 */
export function useRecentTitles(stackIds: string[]) {
  const ids = [...new Set(stackIds)].slice(0, 50);
  return useQuery({
    queryKey: ['explore', 'recent-titles', ids.join(',')],
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from('stack_posts')
        .select('id, stack_id, title, created_at')
        .in('stack_id', ids)
        .is('hidden_at', null)
        .order('created_at', { ascending: false })
        .limit(Math.min(ids.length * 6, 200))
        .abortSignal(signal)
        .returns<{ id: string; stack_id: string; title: string; created_at: string }[]>();
      if (error) throw new Error('최근 글을 불러오지 못했어요.');
      const by = new Map<string, { id: string; title: string; createdAt: string }[]>();
      for (const r of data) {
        const list = by.get(r.stack_id) ?? [];
        if (list.length < 2) list.push({ id: r.id, title: r.title, createdAt: r.created_at });
        by.set(r.stack_id, list);
      }
      return by;
    },
  });
}
