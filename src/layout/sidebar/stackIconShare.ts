import { createContext, useContext } from 'react';

/**
 * 사이드바 Stack 아이콘이 Stack 헤더 아이콘과 layoutId 를 공유할지.
 * 숨겨진 고정 사이드바는 날아가는 연출이 끝나면 공유를 끊는다 — 안 보이는 사이드바 아이콘이 다시 그려지며
 * 공유의 주인이 되어 헤더 아이콘이 투명해지는 문제를 막기 위해.
 */
export const StackIconShare = createContext(true);

export function useStackIconLayoutId(stackId: string): string | undefined {
  return useContext(StackIconShare) ? `stack-avatar-${stackId}` : undefined;
}
