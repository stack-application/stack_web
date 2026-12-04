import { DARK, LIGHT } from './builtins';
import type { Theme, ThemeColors } from './tokens';

const CACHE_KEY = 'stack:theme-cache';

/** 테마 전환 시 색이 부드럽게 바뀌도록 잠깐 전환 클래스를 붙인다 */
let transitionTimer: number | undefined;
function withColorTransition(run: () => void, animate: boolean) {
  const root = document.documentElement;
  if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return run();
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
