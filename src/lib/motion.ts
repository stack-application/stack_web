import type { Transition } from 'motion/react';

/**
 * 인터랙션 기본값 — 바운스 없이 쫀득하게.
 * bounce: 0 인 스프링은 오버슈트 없이 빠르게 붙고 부드럽게 멈춘다.
 */
export const spring = {
  /** 버튼, 토글, 인디케이터 등 작은 요소 */
  snappy: { type: 'spring', duration: 0.32, bounce: 0 },
  /** 패널, 모달, 레이아웃 이동 */
  smooth: { type: 'spring', duration: 0.45, bounce: 0 },
  /** 페이지 전환 등 큰 이동 */
  gentle: { type: 'spring', duration: 0.6, bounce: 0 },
} satisfies Record<string, Transition>;

/** CSS 에서도 같은 느낌을 쓰도록 index.css 의 --ease-out 과 동일한 곡선 */
export const easeOut = [0.22, 1, 0.36, 1] as const;
