import { useEffect, useRef } from 'react';

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const modLabel = isMac ? '⌘' : 'Ctrl';

/**
 * 단축키. code 는 KeyboardEvent.code (키보드 배열과 무관 — 한글 입력 중에도 동작)
 * mod: Ctrl(맥은 ⌘) 필요 여부
 */
export function useHotkey(code: string, handler: (e: KeyboardEvent) => void, { mod = true, enabled = true } = {}) {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== code || e.repeat) return;
      const modDown = isMac ? e.metaKey : e.ctrlKey;
      if (mod !== modDown || e.altKey) return;
      e.preventDefault();
      ref.current(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [code, mod, enabled]);
}
