import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import type { StackRole } from '@/features/stacks/types';
import { supabase } from '@/lib/supabase';

/** 사용자 프로필 정보 위젯 설정 (DB private.widget_spec('profile') 와 같은 키) */
export interface ProfileConfig {
  /** 위쪽 작은 제목 (비우면 없음) */
  title: string;
  /** 세로: 사진 위 · 정보 아래 / 가로: 사진 왼쪽 · 정보 오른쪽 */
  layout: 'vertical' | 'horizontal';
  avatarSize: 'sm' | 'md' | 'lg';
  align: 'left' | 'center';
  /** 카드(면 + 테두리) / 바탕 없이 */
  surface: 'card' | 'plain';
  radius: number;
  showHandle: boolean;
  showRole: boolean;
  showJoined: boolean;
  showVisits: boolean;
  showPosts: boolean;
  showComments: boolean;
  showLikes: boolean;
}

export const PROFILE_DEFAULTS: ProfileConfig = {
  title: '',
  layout: 'vertical',
  avatarSize: 'md',
  align: 'left',
  surface: 'card',
  radius: 16,
  showHandle: true,
  showRole: true,
  showJoined: true,
  showVisits: true,
  showPosts: true,
  showComments: true,
  showLikes: true,
};

export const readProfileConfig = (raw: Record<string, unknown>): ProfileConfig => ({ ...PROFILE_DEFAULTS, ...(raw as Partial<ProfileConfig>) });

export interface MyStackStats {
  role: StackRole | null;
  joinedAt: string | null;
  visits: number;
  posts: number;
  comments: number;
  likes: number;
}

export const myStatsKey = (stackId: string, uid: string | null) => ['stack-my-stats', stackId, uid] as const;

/** 이 Stack 에서 내 정보 (로그인 안 했으면 없음) */
export function useMyStackStats(stackId: string) {
  const uid = useUserId();
  return useQuery({
    queryKey: myStatsKey(stackId, uid),
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async (): Promise<MyStackStats | null> => {
      const { data, error } = await supabase.rpc('stack_my_stats', { p_stack: stackId });
      if (error) throw new Error('내 정보를 불러오지 못했어요.');
      if (!data) return null;
      const d = data as { role: StackRole | null; joined_at: string | null; visits: number; posts: number; comments: number; likes: number };
      return { role: d.role, joinedAt: d.joined_at, visits: d.visits, posts: d.posts, comments: d.comments, likes: d.likes };
    },
  });
}

/** Stack 에 들어오면 오늘 방문을 남김 (하루 한 번은 서버가 보장, 같은 탭에서는 한 번만 보냄) */
export function useRecordVisit(stackId: string | undefined) {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!stackId || !uid) return;
    const key = `stack:visit:${stackId}:${uid}:${new Date().toDateString()}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* 저장 공간이 없어도 서버가 하루 한 번만 셈 */
    }
    void supabase.rpc('record_stack_visit', { p_stack: stackId }).then(({ error }) => {
      if (!error) void qc.invalidateQueries({ queryKey: myStatsKey(stackId, uid) });
    });
  }, [stackId, uid, qc]);
}

const two = (n: number) => String(n).padStart(2, '0');
/** 2023.09.09. */
export const formatDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}.`;
};

export const ROLE_LABEL: Record<StackRole, string> = { owner: '소유자', admin: '운영진', member: '멤버' };
