import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

/**
 * 환영 메시지: 운영진이 쓴 글을 새 멤버에게 (알림 + Stack 첫 화면 카드, 가입하고 14일 · 닫으면 다시 안 나옴)
 */
export interface Welcome {
  enabled: boolean;
  content: JSONContent;
  updatedAt: string;
}
export const welcomeKey = (stackId: string) => ['welcome', stackId] as const;
const SHOW_DAYS = 14;

const MESSAGES: Record<string, string> = {
  forbidden: '환영 메시지를 바꿀 권한이 없어요.',
  stack_pending_deletion: '삭제 예정인 Stack 이에요.',
  invalid_welcome: '내용을 저장하지 못했어요. 사진 · 파일은 이 Stack 에 올린 것만 넣을 수 있어요.',
};

/** 이 Stack 의 환영 메시지 (멤버 · 운영진만 보임, 없으면 null) */
export function useWelcome(stackId: string | undefined) {
  const uid = useUserId();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...welcomeKey(stackId ?? ''), uid],
    enabled: !!stackId && !!uid,
    staleTime: 60_000,
    queryFn: async (): Promise<Welcome | null> => {
      const { data, error } = await supabase
        .from('stack_welcomes')
        .select('enabled, content, updated_at')
        .eq('stack_id', stackId!)
        .maybeSingle<{ enabled: boolean; content: JSONContent; updated_at: string }>();
      if (error) throw new Error('환영 메시지를 불러오지 못했어요.');
      return data ? { enabled: data.enabled, content: data.content, updatedAt: data.updated_at } : null;
    },
  });
  // 운영진이 고치면 바로
  useEffect(() => {
    if (!stackId || !uid) return;
    return live(
      `welcome:${stackId}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_welcomes', filter: `stack_id=eq.${stackId}` }, () => {
            void qc.invalidateQueries({ queryKey: welcomeKey(stackId) });
          }),
      () => void qc.invalidateQueries({ queryKey: welcomeKey(stackId) }),
    );
  }, [stackId, uid, qc]);
  return q;
}

export async function saveWelcome(qc: ReturnType<typeof useQueryClient>, stackId: string, enabled: boolean, content: JSONContent) {
  const { error } = await supabase.rpc('save_stack_welcome', { p_stack: stackId, p_enabled: enabled, p_content: content });
  if (error) throw new Error(MESSAGES[error.message] ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
  await qc.invalidateQueries({ queryKey: welcomeKey(stackId) });
}

/** 빈 문서인지 (글자 · 사진 · 블록이 없음) */
export const isEmptyWelcome = (d: JSONContent | null | undefined) =>
  !d?.content?.some((n) => n.type !== 'paragraph' || (n.content ?? []).length > 0);

/** 첫 화면에 환영 카드를 띄울지: 켜져 있고 · 내용이 있고 · 가입한 지 14일 안이고 · 아직 안 닫았을 때 */
export function useWelcomeCard(stackId: string) {
  const uid = useUserId();
  const welcome = useWelcome(stackId);
  const me = useQuery({
    queryKey: [...welcomeKey(stackId), 'me', uid],
    enabled: !!uid && !!welcome.data?.enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [m, d] = await Promise.all([
        supabase.from('stack_members').select('joined_at').eq('stack_id', stackId).eq('user_id', uid!).maybeSingle<{ joined_at: string }>(),
        supabase.from('stack_welcome_dismissals').select('stack_id').eq('stack_id', stackId).maybeSingle(),
      ]);
      return { joinedAt: m.data?.joined_at ?? null, dismissed: !!d.data };
    },
  });
  const w = welcome.data;
  const fresh = !!me.data?.joinedAt && Date.now() - Date.parse(me.data.joinedAt) < SHOW_DAYS * 86_400_000;
  const show = !!w && w.enabled && !isEmptyWelcome(w.content) && fresh && !me.data?.dismissed;
  return { show, content: w?.content ?? null };
}

export async function dismissWelcome(qc: ReturnType<typeof useQueryClient>, uid: string, stackId: string) {
  qc.setQueryData([...welcomeKey(stackId), 'me', uid], (d: { joinedAt: string | null; dismissed: boolean } | undefined) => (d ? { ...d, dismissed: true } : d));
  await supabase.rpc('dismiss_stack_welcome', { p_stack: stackId });
}
