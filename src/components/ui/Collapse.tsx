import { motion, PresenceContext, type HTMLMotionProps } from 'motion/react';
import { useContext, useState } from 'react';

/**
 * 펼쳐지고 접히는 영역 (height 0 ↔ auto). 높이가 움직이는 동안에만 넘침을 가린다
 * → 다 펼쳐진 뒤에는 안쪽 칩의 테두리 · 그림자가 가장자리에서 잘리지 않음.
 * initial / animate / exit 은 그대로 넘겨 쓴다.
 */
export function Collapse({ onAnimationStart, onAnimationComplete, style, ...props }: HTMLMotionProps<'div'>) {
  // AnimatePresence initial={false} 로 처음부터 펼쳐져 있으면 움직이지 않으니 가리지 않음
  const presence = useContext(PresenceContext);
  // initial={false} 로 처음부터 펼쳐져 있으면 (AnimatePresence 든 자기 자신이든) 움직이지 않으니 가리지 않음
  const [moving, setMoving] = useState(presence?.initial !== false && props.initial !== false);
  return (
    <motion.div
      {...props}
      style={{ ...style, overflow: moving ? 'hidden' : 'visible' }}
      onAnimationStart={(d) => {
        setMoving(true);
        onAnimationStart?.(d);
      }}
      onAnimationComplete={(d) => {
        setMoving(false);
        onAnimationComplete?.(d);
      }}
    />
  );
}
