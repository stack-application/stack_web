import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * 고른 점선 테두리 (감싼 칸에 겹쳐 그림 — 칸은 relative).
 * 브라우저 기본 점선(border-dashed)은 둥근 모서리에서 점이 끊겨 잘린 듯 보여서,
 * 둘레 길이를 재서 점 · 틈이 딱 나눠떨어지게 그린다. 색은 글자색(currentColor) → text-* 로.
 */
export function DashedBorder({ radius = 8, dash = 4, gap = 3, width = 1, className }: { radius?: number; dash?: number; gap?: number; width?: number; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((s) => (s.w === r.width && s.h === r.height ? s : { w: r.width, h: r.height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const inset = width / 2;
  const w = Math.max(0, size.w - width);
  const h = Math.max(0, size.h - width);
  const r = Math.min(radius - inset, w / 2, h / 2);
  // 둘레를 점 + 틈 단위로 나눠 떨어지게 (마지막 점이 첫 점에 붙어 끊겨 보이지 않게)
  const perimeter = 2 * (w + h) - (8 - 2 * Math.PI) * Math.max(r, 0);
  const period = dash + gap;
  const count = Math.max(1, Math.round(perimeter / period));

  return (
    <svg ref={ref} aria-hidden className={cn('pointer-events-none absolute inset-0 size-full overflow-visible', className)}>
      {size.w > 0 && (
        <rect
          x={inset}
          y={inset}
          width={w}
          height={h}
          rx={Math.max(r, 0)}
          fill="none"
          stroke="currentColor"
          strokeWidth={width}
          pathLength={count * period}
          strokeDasharray={`${dash} ${gap}`}
        />
      )}
    </svg>
  );
}
