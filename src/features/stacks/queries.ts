import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MOCK_STACKS } from './mock';
import type { StackSummary } from './types';

// 데이터 단계에서 이 두 함수만 Supabase 조회 + Realtime 구독으로 교체하면 된다.
async function fetchMyStacks(): Promise<StackSummary[]> {
  return MOCK_STACKS;
}

async function fetchStack(slug: string): Promise<StackSummary | null> {
  return MOCK_STACKS.find((s) => s.slug === slug) ?? null;
}

export const stackKeys = {
  mine: ['stacks', 'mine'] as const,
  detail: (slug: string) => ['stacks', 'detail', slug] as const,
};

export function useMyStacks() {
  return useQuery({ queryKey: stackKeys.mine, queryFn: fetchMyStacks });
}

export function useStack(slug: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: stackKeys.detail(slug ?? ''),
    queryFn: () => fetchStack(slug!),
    enabled: !!slug,
    // 내 Stack 목록에 이미 있으면 바로 사용 → 들어가는 순간 헤더가 비어 있지 않음 (전환 애니메이션이 끊기지 않게)
    initialData: () => qc.getQueryData<StackSummary[]>(stackKeys.mine)?.find((s) => s.slug === slug),
  });
}
