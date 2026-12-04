import { motion } from 'motion/react';
import { spring } from '@/lib/motion';
import { MARK } from './brand/logoPaths';

/**
 * 층이 아래에서부터 한 장씩 쌓이는 Stack 아이콘. 색은 currentColor.
 * intro: 한 번 쌓이며 등장 · loading: 층이 차례로 살짝 들렸다 내려앉기를 반복
 */
export function AnimatedLogo({ className, mode = 'intro', delay = 0 }: { className?: string; mode?: 'intro' | 'loading'; delay?: number }) {
  // MARK.layers 는 위 → 아래 순서. 아래층부터 쌓이도록 뒤집어 순번을 매김
  const n = MARK.layers.length;
  return (
    <svg viewBox={`0 0 ${MARK.width} ${MARK.height}`} fill="currentColor" aria-hidden className={className} style={{ overflow: 'visible' }}>
      {MARK.layers.map((d, i) => {
        const order = n - 1 - i;
        return (
          <motion.path
            key={i}
            d={d}
            {...(mode === 'intro'
              ? {
                  initial: { opacity: 0, y: -MARK.height * 0.18 },
                  animate: { opacity: 1, y: 0 },
                  transition: { ...spring.smooth, delay: delay + order * 0.11 },
                }
              : {
                  initial: { y: 0 },
                  animate: { y: [0, -MARK.height * 0.06, 0] },
                  transition: { duration: 1.1, ease: [0.45, 0, 0.55, 1], repeat: Infinity, delay: order * 0.14, repeatDelay: 0.35 },
                })}
          />
        );
      })}
    </svg>
  );
}
