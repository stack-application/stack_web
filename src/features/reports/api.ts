import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUserId } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';

export type ReportTarget = 'post' | 'comment' | 'stack' | 'user' | 'message';
export type ReportReason = 'spam' | 'abuse' | 'sexual' | 'violence' | 'illegal' | 'copyright' | 'privacy' | 'other';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export const REASONS: { value: ReportReason; label: string; desc: string }[] = [
  { value: 'spam', label: '스팸 · 광고', desc: '같은 내용 도배, 홍보 · 광고' },
  { value: 'abuse', label: '욕설 · 괴롭힘', desc: '모욕, 따돌림, 특정인 공격' },
  { value: 'sexual', label: '음란 · 선정적', desc: '성적인 내용이나 사진' },
  { value: 'violence', label: '폭력 · 위험', desc: '폭력, 자해, 위협' },
  { value: 'illegal', label: '불법 정보', desc: '불법 거래, 도박, 범죄' },
  { value: 'copyright', label: '저작권 침해', desc: '허락 없이 올린 남의 글 · 사진 · 영상' },
  { value: 'privacy', label: '개인정보 노출', desc: '연락처, 주소, 얼굴 등 다른 사람의 정보' },
  { value: 'other', label: '기타', desc: '그 밖의 문제 (아래에 적어 주세요)' },
];
export const reasonLabel = (r: string) => REASONS.find((x) => x.value === r)?.label ?? '기타';

const MESSAGES: Record<string, string> = {
  forbidden: '지금은 신고할 수 없어요.',
  invalid_reason: '신고 사유를 골라 주세요.',
  report_limit: '오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요.',
  not_found: '이미 지워졌거나 볼 수 없는 내용이에요.',
  cannot_suspend_admin: '운영자는 이용 제한할 수 없어요.',
  comment_hidden: '운영진이 가린 댓글은 고칠 수 없어요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

export async function reportContent(type: ReportTarget, target: string, reason: ReportReason, detail: string) {
  const { error } = await supabase.rpc('report_content', { p_type: type, p_target: target, p_reason: reason, p_detail: detail });
  if (error) throw friendly(error);
}

export interface ReportGroup {
  targetType: ReportTarget;
  targetId: string;
  /** 사람 · 메시지 신고는 Stack 없음 */
  stack: { id: string; slug: string; name: string } | null;
  count: number;
  last: string;
  reasons: ReportReason[];
  items: { id: string; reason: ReportReason; detail: string; createdAt: string; reporter: string }[];
  snapshot: { title?: string; excerpt?: string; author_id?: string; author_name?: string; post_id?: string; handle?: string };
  action: string | null;
  handledAt: string | null;
  state: { exists: boolean; hidden?: boolean; deletion?: string | null; suspended?: boolean };
}

type Raw = Omit<ReportGroup, 'targetType' | 'targetId' | 'items' | 'handledAt'> & {
  target_type: ReportTarget;
  target_id: string;
  handled_at: string | null;
  items: { id: string; reason: ReportReason; detail: string; created_at: string; reporter: string }[];
};

export const reportsKey = ['reports'] as const;

/** 신고 목록 (대상별로 묶음). stackId 가 있으면 그 Stack 의 글 · 댓글 신고, 없으면 전체(사이트 운영자) */
export function useReports(stackId: string | null, status: ReportStatus) {
  const uid = useUserId();
  return useQuery({
    queryKey: [...reportsKey, stackId ?? 'site', status, uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_reports', { p_stack: stackId, p_status: status, p_limit: 100, p_offset: 0 });
      if (error) throw friendly(error);
      return ((data ?? []) as Raw[]).map(
        (g): ReportGroup => ({
          targetType: g.target_type,
          targetId: g.target_id,
          stack: g.stack,
          count: g.count,
          last: g.last,
          reasons: g.reasons,
          items: g.items.map((i) => ({ id: i.id, reason: i.reason, detail: i.detail, createdAt: i.created_at, reporter: i.reporter })),
          snapshot: g.snapshot ?? {},
          action: g.action,
          handledAt: g.handled_at,
          state: g.state,
        }),
      );
    },
  });
}

export async function moderate(qc: ReturnType<typeof useQueryClient>, type: ReportTarget, target: string, action: 'hide' | 'unhide' | 'delete') {
  const { error } = await supabase.rpc('moderate', { p_type: type, p_target: target, p_action: action });
  if (error) throw friendly(error);
  await qc.invalidateQueries({ queryKey: reportsKey });
}

export async function resolveReports(qc: ReturnType<typeof useQueryClient>, type: ReportTarget, target: string, status: 'resolved' | 'dismissed') {
  const { error } = await supabase.rpc('resolve_reports', { p_type: type, p_target: target, p_status: status });
  if (error) throw friendly(error);
  await qc.invalidateQueries({ queryKey: reportsKey });
}

// ── 사이트 운영자 ────────────────────────────────────────────────────────
export function useIsSiteAdmin() {
  const uid = useUserId();
  return useQuery({
    queryKey: ['site-admin', uid],
    enabled: !!uid,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('is_site_admin');
      if (error) return false;
      return !!data;
    },
    select: (v) => !!uid && v,
  });
}

export interface Suspension {
  userId: string;
  name: string;
  handle: string;
  until: string;
  reason: string;
}
export function useSuspensions(enabled: boolean) {
  return useQuery({
    queryKey: ['suspensions'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_suspensions');
      if (error) throw friendly(error);
      return ((data ?? []) as { user_id: string; name: string; handle: string; until: string; reason: string }[]).map(
        (s): Suspension => ({ userId: s.user_id, name: s.name, handle: s.handle, until: s.until, reason: s.reason }),
      );
    },
  });
}

/** 이용 제한 (days 가 없으면 풀기) */
export async function suspendUser(qc: ReturnType<typeof useQueryClient>, userId: string, days: number | null, reason: string) {
  const { error } = await supabase.rpc('admin_suspend_user', { p_user: userId, p_days: days, p_reason: reason });
  if (error) throw friendly(error);
  await qc.invalidateQueries({ queryKey: ['suspensions'] });
}

/** 내 이용 제한 (화면 안내) */
export function useMySuspension() {
  const uid = useUserId();
  return useQuery({
    queryKey: ['my-suspension', uid],
    enabled: !!uid,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_suspension');
      if (error) return null;
      return (data as { until: string; reason: string } | null) ?? null;
    },
  });
}
