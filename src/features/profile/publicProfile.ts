import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { avatarOf } from '@/features/stacks/members/api';
import { stackBannerUrl, stackLogoUrl } from '@/features/stacks/queries';
import type { ExploreStack } from '@/features/explore/api';
import type { StackIcon } from '@/features/stacks/types';
import { env } from '@/lib/env';
import { profileBannerUrl } from '@/features/auth/useMe';
import { supabase } from '@/lib/supabase';

/** 다른 사람에게 보이는 프로필 (/u/:handle) */
export interface PublicProfile {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  /** 배너 (가로로 긴 사진 · GIF 도) */
  bannerUrl: string | null;
  /** 소개 글 */
  bio: string | null;
  createdAt: string;
}

export const profileHref = (handle: string) => `/u/${handle}`;

export function usePublicProfile(handle: string | undefined) {
  return useQuery({
    queryKey: ['profile', 'public', handle],
    enabled: !!handle,
    staleTime: 60_000,
    queryFn: async (): Promise<PublicProfile | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, handle, display_name, avatar_url, avatar_path, banner_path, bio, created_at')
        .eq('handle', handle!.toLowerCase())
        .maybeSingle<{ id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null; banner_path: string | null; bio: string | null; created_at: string }>();
      if (error) throw new Error('프로필을 불러오지 못했어요.');
      return data
        ? { id: data.id, handle: data.handle, displayName: data.display_name, avatarUrl: avatarOf(data), bannerUrl: data.banner_path ? profileBannerUrl(data.banner_path) : null, bio: data.bio, createdAt: data.created_at }
        : null;
    },
  });
}

/** 숫자: 글 · 댓글 · 받은 좋아요 · 운영하는 Stack (가린 · 지운 것 빼고) */
export function useProfileSummary(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', 'summary', userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('profile_summary', { p_user: userId! });
      if (error) throw new Error('프로필을 불러오지 못했어요.');
      const r = ((data ?? []) as { posts: number; comments: number; likes: number; stacks: number }[])[0];
      return r ?? { posts: 0, comments: 0, likes: 0, stacks: 0 };
    },
  });
}

/** 운영하는 Stack (주인 · 운영진) — 탐색과 같은 카드로 보여 주려고 카드 모양(ExploreStack)으로 */
export function useProfileStacks(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', 'stacks', userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('profile_stacks', { p_user: userId! });
      if (error) throw new Error('Stack 을 불러오지 못했어요.');
      return (
        (data ?? []) as {
          id: string;
          slug: string;
          name: string;
          description: string | null;
          logo_path: string | null;
          logo_color: string;
          banner_path: string | null;
          join_mode: ExploreStack['joinMode'];
          member_count: number;
          post_count: number;
          last_post_at: string | null;
          created_at: string;
          role: 'owner' | 'admin';
        }[]
      ).map((r) => ({
        role: r.role,
        stack: {
          id: r.id,
          slug: r.slug,
          name: r.name,
          description: r.description,
          icon: { url: r.logo_path ? stackLogoUrl(r.logo_path) : undefined, color: r.logo_color } as StackIcon,
          banner: r.banner_path ? stackBannerUrl(r.banner_path) : null,
          joinMode: r.join_mode,
          members: r.member_count,
          posts: r.post_count,
          lastPostAt: r.last_post_at,
          createdAt: r.created_at,
        } satisfies ExploreStack,
      }));
    },
  });
}

type StackRef = { slug: string; name: string; logo_path: string | null; logo_color: string; deletion_scheduled_for: string | null } | null;
const stackOf = (s: StackRef) =>
  s && !s.deletion_scheduled_for ? { slug: s.slug, name: s.name, icon: { url: s.logo_path ? stackLogoUrl(s.logo_path) : undefined, color: s.logo_color } as StackIcon } : null;
const STACK_REF = 'slug, name, logo_path, logo_color, deletion_scheduled_for';
const PAGE = 20;

export interface ProfilePost {
  id: string;
  title: string;
  excerpt: string;
  thumbUrl: string | null;
  likes: number;
  comments: number;
  views: number;
  createdAt: string;
  board: string | null;
  stack: NonNullable<ReturnType<typeof stackOf>>;
}

export function useProfilePosts(userId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ['profile', 'posts', userId],
    enabled: !!userId,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: { items: ProfilePost[]; size: number }, pages) => (last.size < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase
        .from('stack_posts')
        .select(`id, title, excerpt, thumb_path, like_count, comment_count, view_count, created_at, board:stack_boards!board_id(name), stack:stacks!stack_id(${STACK_REF})`)
        .eq('author_id', userId!)
        .is('hidden_at', null)
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<
          {
            id: string;
            title: string;
            excerpt: string;
            thumb_path: string | null;
            like_count: number;
            comment_count: number;
            view_count: number;
            created_at: string;
            board: { name: string } | null;
            stack: StackRef;
          }[]
        >();
      if (error) throw new Error('글을 불러오지 못했어요.');
      const items: ProfilePost[] = [];
      for (const r of data) {
        const stack = stackOf(r.stack);
        if (!stack) continue;
        items.push({
          id: r.id,
          title: r.title,
          excerpt: r.excerpt,
          thumbUrl: r.thumb_path ? `${env.supabaseUrl}/storage/v1/object/public/post-media/${r.thumb_path}` : null,
          likes: r.like_count,
          comments: r.comment_count,
          views: r.view_count,
          createdAt: r.created_at,
          board: r.board?.name ?? null,
          stack,
        });
      }
      return { items, size: data.length };
    },
  });
}

export interface ProfileComment {
  id: string;
  excerpt: string;
  hasImage: boolean;
  likes: number;
  createdAt: string;
  post: { id: string; title: string };
  stack: NonNullable<ReturnType<typeof stackOf>>;
}

export function useProfileComments(userId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ['profile', 'comments', userId],
    enabled: !!userId,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: { items: ProfileComment[]; size: number }, pages) => (last.size < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase
        .from('stack_comments')
        .select(`id, excerpt, has_image, like_count, created_at, post:stack_posts!post_id(id, title, stack:stacks!stack_id(${STACK_REF}))`)
        .eq('author_id', userId!)
        .eq('deleted', false)
        .eq('hidden', false)
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<
          { id: string; excerpt: string; has_image: boolean; like_count: number; created_at: string; post: { id: string; title: string; stack: StackRef } | null }[]
        >();
      if (error) throw new Error('댓글을 불러오지 못했어요.');
      const items: ProfileComment[] = [];
      for (const r of data) {
        const stack = stackOf(r.post?.stack ?? null);
        if (!r.post || !stack) continue;
        items.push({ id: r.id, excerpt: r.excerpt, hasImage: r.has_image, likes: r.like_count, createdAt: r.created_at, post: { id: r.post.id, title: r.post.title }, stack });
      }
      return { items, size: data.length };
    },
  });
}
