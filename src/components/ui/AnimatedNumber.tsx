import { AnimatePresence, motion } from 'motion/react';
import { memo, useMemo } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** 자리마다 숫자 띠가 굴러가며 바뀌는 숫자 (오도미터 효과) */
export const AnimatedNumber = memo(function AnimatedNumber({
  value,
  className,
  format = (n) => n.toLocaleString('ko-KR'),
}: {
  value: number;
  className?: string;
  format?: (n: number) => string;
}) {
  const text = format(value);
  // 오른쪽 자리부터 key 를 매겨 자릿수가 늘거나 줄어도 같은 자리끼리 이어서 굴러가게 한다
  const chars = useMemo(
    () =>
      [...text]
        .reverse()
        .map((ch, i) => ({ ch, key: `p${i}` }))
        .reverse(),
    [text],
  );

  return (
    <span className={cn('inline-flex tabular-nums', className)} aria-label={text} role="text">
      <AnimatePresence initial={false} mode="popLayout">
        {chars.map(({ ch, key }) => (
          <motion.span
            key={key}
            // 숫자(글자)가 바뀔 때만 자리 이동 — 감싼 화면이 움직이거나 크기가 바뀔 때 따라 흔들리지 않게
            layout="position"
            layoutDependency={text}
            aria-hidden
            className="relative inline-block overflow-hidden"
            style={{ height: '1.2em', lineHeight: '1.2em' }}
            initial={{ opacity: 0, y: '0.4em', filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
            exit={{ opacity: 0, y: '-0.4em', filter: 'blur(2px)' }}
            transition={spring.smooth}
          >
            {/^\d$/.test(ch) ? <DigitColumn digit={Number(ch)} /> : <span>{ch}</span>}
          </motion.span>
        ))}
      </AnimatePresence>
    </span>
  );
});

function DigitColumn({ digit }: { digit: number }) {
  return (
    <>
      {/* 너비 확보용 (보이지 않음) */}
      <span className="invisible">0</span>
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col items-center"
        initial={false}
        animate={{ y: `${-digit * 1.2}em` }}
        transition={spring.smooth}
      >
        {DIGITS.map((d) => (
          <span key={d} style={{ height: '1.2em' }}>
            {d}
          </span>
        ))}
      </motion.span>
    </>
  );
}
