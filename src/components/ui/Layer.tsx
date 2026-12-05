import { LayoutGroupContext, MotionContext } from 'motion/react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FRESH_MOTION = {};
const FRESH_GROUP = {};

/**
 * 화면 맨 위 층(document.body)에 띄우기 (대화상자 · 크게 보기 등).
 * React 로는 연 곳 안에 있어서, 그냥 portal 로 띄우면 애니메이션 위치 계산이 연 곳(줄여 보이는 편집 화면 · 움직이는 위젯 등)의
 * 변형을 따라가 숫자·선택 표시가 엉뚱하게 튀었다가 돌아온다 → 애니메이션 계산을 여기서 새로 시작한다.
 */
export function Layer({ children }: { children: ReactNode }) {
  return createPortal(
    <MotionContext.Provider value={FRESH_MOTION}>
      <LayoutGroupContext.Provider value={FRESH_GROUP}>{children}</LayoutGroupContext.Provider>
    </MotionContext.Provider>,
    document.body,
  );
}
