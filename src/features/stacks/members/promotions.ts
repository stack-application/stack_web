import { useQuery } from '@tanstack/react-query';
import { useUserId } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';
import { friendly } from './api';

/**
 * 자동 등업: 클래스마다 규칙 하나 — 가입 며칠 · 방문한 날 · 글 · 댓글 수 (0 = 안 봄, 모두 채워야).
 * 서버가 방문 · 글 · 댓글 · 가입 때와 규칙을 저장할 때 검사해서 클래스를 줌 (한 번 준 것은 다시 안 줌)
 */
export interface PromotionRule {
  classId: string;
  minDays: number;
  minVisits: number;
  minPosts: number;
  minComments: number;
  /** 이 클래스가 되면 등업 규칙이 있는 더 낮은 클래스는 뺌 */
  replaceLower: boolean;
}

export const PROMOTION_LIMITS = { minDays: 3650, minVisits: 10000, minPosts: 10000, minComments: 100000 } as const;
export type PromotionField = keyof typeof PROMOTION_LIMITS;

export const promotionsKey = (stackId: string) => ['stack-promotions', stackId] as const;

type Row = { class_id: string; min_days: number; min_visits: number; min_posts: number; min_comments: number; replace_lower: boolean };

export function usePromotionRules(stackId: string | undefined) {
  return useQuery({
    queryKey: promotionsKey(stackId ?? ''),
    enabled: !!stackId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stack_promotion_rules')
        .select('class_id, min_days, min_visits, min_posts, min_comments, replace_lower')
        .eq('stack_id', stackId!)
        .returns<Row[]>();
      if (error) throw new Error('등업 규칙을 불러오지 못했어요.');
      return data.map((r): PromotionRule => ({
        classId: r.class_id,
        minDays: r.min_days,
        minVisits: r.min_visits,
        minPosts: r.min_posts,
        minComments: r.min_comments,
        replaceLower: r.replace_lower,
      }));
    },
  });
}

/** 저장하고 지금 멤버 모두 검사 → 새로 등업한 수 */
export async function savePromotionRules(stackId: string, rules: PromotionRule[]) {
  const { data, error } = await supabase.rpc('save_stack_promotions', {
    p_stack: stackId,
    p_rules: rules.map((r) => ({
      class_id: r.classId,
      min_days: r.minDays,
      min_visits: r.minVisits,
      min_posts: r.minPosts,
      min_comments: r.minComments,
      replace_lower: r.replaceLower,
    })),
  });
  if (error) throw friendly(error);
  return (data as number | null) ?? 0;
}

/** 조건 한 줄: "가입 7일 · 방문 5일 · 글 3개 · 댓글 10개" (모두 0 이면 null = 가입하면 바로) */
export function ruleConditions(r: Pick<PromotionRule, PromotionField>) {
  const parts = [
    r.minDays > 0 && `가입 ${r.minDays}일`,
    r.minVisits > 0 && `방문 ${r.minVisits}일`,
    r.minPosts > 0 && `글 ${r.minPosts}개`,
    r.minComments > 0 && `댓글 ${r.minComments}개`,
  ].filter(Boolean) as string[];
  return parts.length ? parts.join(' · ') : null;
}

export interface PromotionProgress {
  joinedAt: string;
  visits: number;
  posts: number;
  comments: number;
  /** 이미 올려 준 클래스 */
  done: string[];
}

/** 내 등업 진행 (이 Stack 멤버일 때만) */
export function useMyPromotionProgress(stackId: string | undefined, enabled = true) {
  const uid = useUserId();
  return useQuery({
    queryKey: ['promotion-progress', stackId, uid],
    enabled: !!stackId && !!uid && enabled,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_promotion_progress', { p_stack: stackId! });
      if (error) throw new Error('등업 진행을 불러오지 못했어요.');
      if (!data) return null;
      const d = data as { joined_at: string; visits: number; posts: number; comments: number; done: string[] };
      return { joinedAt: d.joined_at, visits: d.visits, posts: d.posts, comments: d.comments, done: d.done } satisfies PromotionProgress;
    },
  });
}
