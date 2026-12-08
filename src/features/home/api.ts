import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useEffect } from 'react';
import { useCan } from '@/features/stacks/members/api';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

export interface StackHome {
  content: JSONContent;
  updatedAt: string;
}

export const homeKey = (stackId: string) => ['stack-home', stackId] as const;

/** Stack 홈 (없으면 null → 첫 화면은 글 목록) */
export function useStackHome(stackId: string | undefined) {
  return useQuery({
    queryKey: homeKey(stackId ?? ''),
    enabled: !!stackId,
    staleTime: 60_000,
    queryFn: async (): Promise<StackHome | null> => {
      const { data, error } = await supabase
        .from('stack_homes')
        .select('content, updated_at')
        .eq('stack_id', stackId!)
        .maybeSingle<{ content: JSONContent; updated_at: string }>();
      if (error) throw new Error('홈을 불러오지 못했어요.');
      return data ? { content: data.content, updatedAt: data.updated_at } : null;
    },
  });
}

/** 홈이 바뀌면 보고 있는 사람 모두에게 바로 */
export function useStackHomeRealtime(stackId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!stackId) return;
    return live(
      `home:${stackId}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_homes', filter: `stack_id=eq.${stackId}` }, () =>
            qc.invalidateQueries({ queryKey: homeKey(stackId) }),
          ),
      () => void qc.invalidateQueries({ queryKey: homeKey(stackId) }),
    );
  }, [stackId, qc]);
}

/** 사이드바에 "홈" 을 보일지: 홈이 있거나, 꾸밀 수 있는 사람 */
export function useHomeEntry(stackId: string | undefined) {
  const home = useStackHome(stackId);
  const can = useCan(stackId);
  return { ready: !home.isPending, exists: !!home.data, show: !!home.data || can('manage_home') };
}

const MESSAGES: Record<string, string> = {
  forbidden: '홈을 꾸밀 권한이 없어요.',
  invalid_post: '내용을 확인해 주세요.',
  stack_pending_deletion: '삭제 예정인 Stack 이에요.',
};

/** 저장 (null 이면 홈 없앰) */
export async function saveStackHome(stackId: string, content: JSONContent | null) {
  const { data, error } = await supabase.rpc('save_stack_home', { p_stack: stackId, p_content: content });
  if (error) throw new Error(MESSAGES[error.message] ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
  return data as string;
}
