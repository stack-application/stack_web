import { useRef } from 'react';
import { cn } from '@/lib/cn';
import { SIDEBAR } from '@/stores/ui';

const clamp = (w: number) => Math.round(Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, w)));

/**
 * 사이드바 오른쪽 가장자리를 끌어 너비 조절.
 * - 아주 좁게 끌면 얇은(아이콘) 모드, 얇은 상태에서 넓게 끌면 기본 모드
 * - 더블클릭: 기본 너비, 방향키: 16px 씩
 * 드래그 중에는 React 를 거치지 않고 너비를 바로 바꾸고(setLive), 손을 뗄 때만 저장(onCommit)한다.
 */
export function ResizeHandle({
  slim,
  getWidth,
  setLive,
  onPreview,
  onCommit,
}: {
  slim: boolean;
  getWidth: () => number;
  setLive: (w: number) => void;
  /** 드래그 시작/모드 미리보기 변경/끝(null) */
  onPreview: (state: { slim: boolean } | null) => void;
  onCommit: (width: number, slim: boolean) => void;
}) {
  const start = useRef<{ x: number; w: number; slim: boolean } | null>(null);

  const end = (el: HTMLElement, pointerId: number) => {
    const s = start.current;
    if (!s) return;
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
    start.current = null;
    document.documentElement.classList.remove('is-resizing');
    onCommit(getWidth(), s.slim);
    onPreview(null);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="사이드바 너비 조절"
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: getWidth(), slim };
        onPreview({ slim });
        document.documentElement.classList.add('is-resizing');
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const raw = s.w + e.clientX - s.x;
        const wantSlim = raw < SIDEBAR.slimSnap;
        if (wantSlim !== s.slim) {
          s.slim = wantSlim;
          onPreview({ slim: wantSlim }); // 모드가 바뀔 때만 React 렌더
        }
        setLive(wantSlim ? SIDEBAR.slim : clamp(raw));
      }}
      onPointerUp={(e) => end(e.currentTarget, e.pointerId)}
      onPointerCancel={(e) => end(e.currentTarget, e.pointerId)}
      onLostPointerCapture={(e) => end(e.currentTarget, e.pointerId)}
      onDoubleClick={() => onCommit(SIDEBAR.default, false)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        if (slim) {
          if (e.key === 'ArrowRight') onCommit(SIDEBAR.min, false);
          return;
        }
        const next = getWidth() + (e.key === 'ArrowRight' ? 16 : -16);
        if (next < SIDEBAR.min) onCommit(getWidth(), true);
        else onCommit(clamp(next), false);
      }}
      className={cn(
        'group absolute top-0 -right-1.5 z-20 h-full w-3 cursor-col-resize touch-none outline-none',
        'after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-accent after:opacity-0 after:transition-opacity after:duration-150',
        'hover:after:opacity-60 focus-visible:after:opacity-100 active:after:opacity-100',
      )}
    />
  );
}
