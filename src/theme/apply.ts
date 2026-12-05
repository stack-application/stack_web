import { DARK, LIGHT } from './builtins';
import { luminance } from './color';
import type { Theme, ThemeColors } from './tokens';

const CACHE_KEY = 'stack:theme-cache';

/** 테마 전환 시 색이 부드럽게 바뀌도록 잠깐 전환 클래스를 붙인다 */
let transitionTimer: number | undefined;
let lastApplyAt = 0;
function withColorTransition(run: () => void, animate: boolean) {
  const root = document.documentElement;
  const now = performance.now();
  // 색 고르기 도구를 끄는 중처럼 연달아 빠르게 바뀔 때는 즉시 반영 (전환이 끼면 한 박자씩 늦게 따라옴)
  const rapid = now - lastApplyAt < 250;
  lastApplyAt = now;
  if (rapid) {
    window.clearTimeout(transitionTimer);
    root.classList.remove('theme-transition');
  }
  if (!animate || rapid || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return run();
  root.classList.add('theme-transition');
  run();
  window.clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => root.classList.remove('theme-transition'), 420);
}

export function applyTheme(theme: Theme, { animate = true, system = false } = {}) {
  const root = document.documentElement;
  withColorTransition(() => {
    for (const [k, v] of Object.entries(theme.colors)) root.style.setProperty(`--c-${k}`, v);
    root.dataset.scheme = theme.scheme;
    root.style.colorScheme = theme.scheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.colors.bg);
    // 아이폰 홈 화면 앱의 상태 표시줄 (다음에 켤 때 반영): 어두운 배경은 투명 · 흰 글자, 밝은 배경은 흰 바탕 · 검은 글자
    document
      .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
      ?.setAttribute('content', luminance(theme.colors.bg) < 0.4 ? 'black-translucent' : 'default');
  }, animate);

  // 다음 방문 첫 페인트용 캐시 (public/theme-init.js 가 읽음)
  const vars: Partial<Record<'light' | 'dark', ThemeColors>> = system
    ? { light: LIGHT.colors, dark: DARK.colors }
    : { [theme.scheme]: theme.colors };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ system, scheme: theme.scheme, vars }));
  } catch {
    /* 저장 공간이 없어도 동작에는 문제 없음 */
  }
}
