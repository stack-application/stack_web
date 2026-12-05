import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useUserId } from '@/features/auth/session';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import type { StackRole, StackRow, StackSummary } from './types';

export const STACK_COLUMNS = 'id, slug, name, description, logo_path, logo_color, banner_path, deletion_scheduled_for, join_mode, join_questions';

export const stackLogoUrl = (path: string) => `${env.supabaseUrl}/storage/v1/object/public/stack-logos/${path}`;
export const stackBannerUrl = (path: string) => `${env.supabaseUrl}/storage/v1/object/public/stack-banners/${path}`;

export const toSummary = (s: StackRow, role?: StackRole): StackSummary => ({
  id: s.id,
  slug: s.slug,
  name: s.name,
  description: s.description ?? null,
  icon: { url: s.logo_path ? stackLogoUrl(s.logo_path) : undefined, color: s.logo_color },
  logoPath: s.logo_path,
  bannerPath: s.banner_path ?? null,
  bannerUrl: s.banner_path ? stackBannerUrl(s.banner_path) : null,
  unread: 0,
  mentions: 0,
  role,
  deletionScheduledFor: s.deletion_scheduled_for,
  joinMode: s.join_mode ?? 'open',
  joinQuestions: s.join_questions ?? [],
});

/** 사이드바·검색에서 쓰는 묶음: 내가 만든 · 함께 운영하는 · 가입한 */
export const STACK_GROUPS: { role: StackRole; label: string }[] = [
  { role: 'owner', label: '내 Stack' },
  { role: 'admin', label: '함께 운영하는 Stack' },
  { role: 'member', label: '가입한 Stack' },
];

export function groupStacks(stacks: StackSummary[]) {
  return STACK_GROUPS.map((g) => ({ ...g, stacks: stacks.filter((s) => s.role === g.role) })).filter((g) => g.stacks.length > 0);
}

async function fetchMyStacks(uid: string): Promise<StackSummary[]> {
  const { data, error } = await supabase
    .from('stack_members')
    .select(`role, joined_at, stacks (${STACK_COLUMNS})`)
    .eq('user_id', uid)
    .order('joined_at', { ascending: true })
    .returns<{ role: StackRole; joined_at: string; stacks: StackRow | null }[]>();
  if (error) throw new Error('내 Stack 목록을 불러오지 못했어요.');
  return data.flatMap((m) => (m.stacks ? [toSummary(m.stacks, m.role)] : []));
}

async function fetchStack(slug: string): Promise<StackSummary | null> {
  const { data, error } = await supabase.from('stacks').select(STACK_COLUMNS).eq('slug', slug).maybeSingle<StackRow>();
  if (error) throw new Error('Stack 을 불러오지 못했어요.');
  return data ? toSummary(data) : null;
}

export const stackKeys = { mine: (uid: string | null) => ['stacks', 'mine', uid] as const, detail: (slug: string) => ['stacks', 'detail', slug] as const };

/** 내가 속한 Stack (로그인 안 했으면 빈 목록) */
export function useMyStacks() {
  const uid = useUserId();
  const q = useQuery({ queryKey: stackKeys.mine(uid), queryFn: () => (uid ? fetchMyStacks(uid) : Promise.resolve([])), staleTime: 30_000 });
  // 사이드바 배지: 새 글 수 · 나를 부른 수를 붙여서
  const badges = useStackBadges().data;
  const data = useMemo(
    () => (q.data && badges ? q.data.map((s) => ({ ...s, unread: badges.get(s.id)?.newPosts ?? 0, mentions: badges.get(s.id)?.mentions ?? 0 })) : q.data),
    [q.data, badges],
  );
  return { ...q, data };
}

export const badgesKey = (uid: string | null) => ['stacks', 'badges', uid] as const;

/** 가입한 Stack 마다 마지막으로 본 뒤 새 글 수(99까지) · 안 읽은 댓글 · 답글 · 언급 수 */
export function useStackBadges() {
  const uid = useUserId();
  return useQuery({
    queryKey: badgesKey(uid),
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_stack_badges');
      if (error) throw new Error('새 글 수를 불러오지 못했어요.');
      return new Map(((data ?? []) as { stack_id: string; new_posts: number; mentions: number }[]).map((r) => [r.stack_id, { newPosts: r.new_posts, mentions: r.mentions }]));
    },
  });
}

/** 이 Stack 을 지금 봤다고 서버에 (들어갈 때 · 나올 때) → 새 글 배지가 꺼짐 */
export function useMarkStackRead(stackId: string | undefined) {
  const qc = useQueryClient();
  const uid = useUserId();
  useEffect(() => {
    if (!stackId || !uid) return;
    const mark = () =>
      void supabase.rpc('mark_stack_read', { p_stack: stackId }).then(({ error }) => {
        if (!error) void qc.invalidateQueries({ queryKey: badgesKey(uid) });
      });
    mark();
    return mark;
  }, [stackId, uid, qc]);
}

/** 앱에서 한 번만: 가입한 Stack 에 글이 올라오면 배지를 새로 */
export function useStackBadgesRealtime(stackIds: string[]) {
  const qc = useQueryClient();
  const uid = useUserId();
  const key = stackIds.slice(0, 100).join(',');
  useEffect(() => {
    if (!uid || !key) return;
    const channel = supabase
      .channel(`badges:${uid}:${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'stack_posts', filter: `stack_id=in.(${key})` }, () => {
        void qc.invalidateQueries({ queryKey: badgesKey(uid) });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [uid, key, qc]);
}

export function useStack(slug: string | undefined) {
  const qc = useQueryClient();
  const uid = useUserId();
  return useQuery({
    queryKey: stackKeys.detail(slug ?? ''),
    queryFn: () => fetchStack(slug!),
    enabled: !!slug,
    // 내 Stack 목록에 이미 있으면 바로 사용 → 들어가는 순간 헤더가 비어 있지 않음 (전환 애니메이션이 끊기지 않게)
    initialData: () => qc.getQueryData<StackSummary[]>(stackKeys.mine(uid))?.find((s) => s.slug === slug),
  });
}

/** 앱에서 한 번만: 내 소속·Stack 정보 변경을 실시간으로 반영 */
export function useMyStacksRealtime() {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    const refresh = () => void qc.invalidateQueries({ queryKey: ['stacks'] });
    const channel = supabase
      .channel(`my-stacks:${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_members', filter: `user_id=eq.${uid}` }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'stacks' }, refresh)
      // 유예가 끝나 완전 삭제될 때
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'stacks' }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [uid, qc]);
}

/** 이 Stack 에서 내 역할 (없으면 null) */
export function useMyRole(slug: string | undefined): StackRole | null {
  const { data } = useMyStacks();
  return data?.find((s) => s.slug === slug)?.role ?? null;
}

/** Stack 멤버 수 · 글 수 (가입 · 탈퇴 · 새 글에 실시간으로) */
export function useStackCounts(stackId: string | undefined) {
  const qc = useQueryClient();
  const key = ['stack-counts', stackId ?? ''];
  useEffect(() => {
    if (!stackId) return;
    const channel = supabase
      .channel(`stack-counts:${stackId}:${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_stats', filter: `stack_id=eq.${stackId}` }, (p) => {
        const r = p.new as { member_count?: number; post_count?: number; last_post_at?: string | null } | null;
        if (r && typeof r.member_count === 'number')
          qc.setQueryData(['stack-counts', stackId], { members: r.member_count, posts: r.post_count ?? 0, lastPostAt: r.last_post_at ?? null });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [stackId, qc]);
  return useQuery({
    queryKey: key,
    enabled: !!stackId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stack_stats')
        .select('member_count, post_count, last_post_at')
        .eq('stack_id', stackId!)
        .maybeSingle<{ member_count: number; post_count: number; last_post_at: string | null }>();
      if (error) throw new Error('Stack 정보를 불러오지 못했어요.');
      return { members: data?.member_count ?? 0, posts: data?.post_count ?? 0, lastPostAt: data?.last_post_at ?? null };
    },
  });
}

/** Stack 자세한 정보: 만든 날 · 주인 (홈의 Stack 정보 블록) */
export function useStackDetails(stackId: string | undefined) {
  return useQuery({
    queryKey: ['stack-details', stackId ?? ''],
    enabled: !!stackId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stacks')
        .select('created_at, owner:profiles!owner_id(id, handle, display_name, avatar_url, avatar_path)')
        .eq('id', stackId!)
        .maybeSingle<{ created_at: string; owner: { id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null } | null }>();
      if (error) throw new Error('Stack 정보를 불러오지 못했어요.');
      return data;
    },
  });
}
