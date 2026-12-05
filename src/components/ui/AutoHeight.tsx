import { animate, motion, useMotionValue, type AnimationPlaybackControls } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { spring } from '@/lib/motion';

/**
 * 안쪽 내용의 높이가 바뀌면(항목 추가·삭제 등) 바깥 높이가 부드럽게 따라간다.
 * 아래 내용이 툭 튀지 않게 할 때 감싸서 쓴다.
 *
 * - 한 번에 바뀐 높이(항목이 생기거나 빠짐)만 애니메이션. 안쪽이 스스로 움직이며 매 프레임 바뀌는 높이
 *   (펼치기 · 접기 등)는 바로 따라감 → 안쪽 애니메이션을 한 박자 늦게 쫓아가며 답답해 보이지 않게
 * - 높이가 움직이는 동안에만 넘치는 부분을 가린다 → 평소에는 선택 테두리·그림자·글자 아랫부분이 잘리지 않음
 * - className 은 안쪽에 붙는다. 안쪽 여백(padding)은 되지만 바깥 여백(margin)은 높이에 안 잡히므로 바깥에서 줄 것
 */
export function AutoHeight({ children, className }: { children: ReactNode; className?: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const height = useMotionValue<number | 'auto'>('auto');
  const [moving, setMoving] = useState(false);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    let anim: AnimationPlaybackControls | null = null;
    let last = 0;
    let first = true;
    // 여백(padding)까지 포함한 실제 높이
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      const now = performance.now();
      const continuous = now - last < 80;
      last = now;
      const cur = height.get();
      if (first || cur === 'auto') {
        first = false;
        height.set(h);
        return;
      }
      if (Math.abs((cur as number) - h) < 0.5) return;
      if (continuous) {
        // 안쪽이 움직이는 중: 그대로 따라감
        anim?.stop();
        anim = null;
        setMoving(false);
        height.set(h);
        return;
      }
      anim?.stop();
      setMoving(true);
      anim = animate(height, h, { ...spring.smooth, onComplete: () => setMoving(false) });
    };
    const ro = new ResizeObserver(measure);
    measure();
    ro.observe(el);
    return () => {
      ro.disconnect();
      anim?.stop();
    };
  }, [height]);

  return (
    <motion.div style={{ height, overflow: moving ? 'hidden' : 'visible' }}>
      <div ref={inner} className={className}>
        {children}
      </div>
    </motion.div>
  );
}
