import { useEffect, useRef, useSyncExternalStore } from 'react';
import { applyTheme } from './apply';
import { resolveTheme, useThemeStore } from './store';
import type { ColorScheme } from './tokens';

const query = () => window.matchMedia('(prefers-color-scheme: dark)');

export function useSystemScheme(): ColorScheme {
  return useSyncExternalStore(
    (cb) => {
      const mq = query();
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => (query().matches ? 'dark' : 'light'),
  );
}

export function useActiveTheme() {
  const choice = useThemeStore((s) => s.choice);
  const customs = useThemeStore((s) => s.customThemes);
  return resolveTheme(choice, customs, useSystemScheme());
}

/** 앱 최상단에서 한 번 호출: 선택된 테마를 문서에 반영 */
export function useThemeSync() {
  const theme = useActiveTheme();
  const system = useThemeStore((s) => s.choice === 'system');
  const first = useRef(true);

  useEffect(() => {
    applyTheme(theme, { animate: !first.current, system });
    first.current = false;
  }, [theme, system]);

  // 다른 탭에서 테마를 바꾸면 이 탭도 따라감
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'stack:theme') void useThemeStore.persist.rehydrate();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
}
