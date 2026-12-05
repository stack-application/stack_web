import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/**
 * 본문(#main) 스크롤을 페이지마다 따로.
 * - 새로 간 페이지는 맨 위, 뒤로 · 앞으로 가면 그 페이지에서 보던 자리 (방문 기록 칸마다 기억)
 * - 같은 페이지 안에서 주소만 바뀌는 것(게시판 고르기 ?board= · 설정 탭 · 대화 바꾸기)은 건드리지 않음
 * - 옮기는 때는 나가는 화면이 다 빠진 뒤 (PageTransition 의 onExitComplete → applyPlannedScroll).
 *   구역(일반 ↔ Stack ↔ 집중 화면)이 바뀔 때는 나가는 화면과 들어오는 화면이 겹치므로, 바로 옮기고
 *   나가는 화면은 보이던 자리에 그대로 붙잡아 둠 (튀지 않게)
 */
const saved = new Map<string, number>();
let planned: number | null = null;
let stopRetry = () => {};

const mainEl = () => document.getElementById('main');

/** 본문을 top 으로. 내용이 아직 덜 그려져서 모자라면 늘어날 때까지 잠깐(최대 1.5초) 다시 맞춤 — 사용자가 스크롤하면 멈춤 */
function scrollMainTo(top: number) {
  const main = mainEl();
  if (!main) return;
  stopRetry();
  main.scrollTop = top;
  if (top <= 0 || Math.abs(main.scrollTop - top) <= 1) return;
  let raf = 0;
  const started = performance.now();
  const stop = () => {
    cancelAnimationFrame(raf);
    main.removeEventListener('wheel', stop);
    main.removeEventListener('touchstart', stop);
    main.removeEventListener('keydown', stop);
    stopRetry = () => {};
  };
  const step = () => {
    main.scrollTop = top;
    if (Math.abs(main.scrollTop - top) <= 1 || performance.now() - started > 1500) return stop();
    raf = requestAnimationFrame(step);
  };
  main.addEventListener('wheel', stop, { passive: true });
  main.addEventListener('touchstart', stop, { passive: true });
  main.addEventListener('keydown', stop);
  stopRetry = stop;
  raf = requestAnimationFrame(step);
}

/** 나가는 화면이 다 빠졌을 때 (빈 화면일 때) 정해 둔 자리로 */
export function applyPlannedScroll() {
  if (planned === null) return;
  const top = planned;
  planned = null;
  scrollMainTo(top);
}

/**
 * AppShell 에서 한 번. page: 전환이 도는 단위(구역 + 페이지), area: 구역.
 * 구역 상자에는 data-area={area} 를 달아 둔다 (나가는 화면을 찾으려고)
 */
export function useScrollMemory(page: string, area: string) {
  const location = useLocation();
  const navType = useNavigationType();
  const prev = useRef({ key: location.key, page, area });

  // 그리기 직후 · 화면에 보이기 전에 (나가는 화면 붙잡기가 튀지 않게)
  useLayoutEffect(() => {
    const p = prev.current;
    if (p.key === location.key) return;
    prev.current = { key: location.key, page, area };
    const main = mainEl();
    const from = main?.scrollTop ?? 0;
    saved.set(p.key, from);
    if (p.page === page) return;
    const target = navType === 'POP' ? (saved.get(location.key) ?? 0) : 0;
    if (p.area === area) {
      planned = target;
      return;
    }
    planned = null;
    scrollMainTo(target);
    const to = main?.scrollTop ?? 0;
    const leaving = main?.querySelector<HTMLElement>(`[data-area]:not([data-area="${CSS.escape(area)}"])`);
    if (leaving && to !== from) leaving.style.translate = `0 ${to - from}px`;
  }, [location.key, page, area, navType]);
}
