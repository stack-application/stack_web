import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { StackLogo } from '@/components/StackLogo';
import { FADE_DURATION, type LogoBox } from './intro';

/**
 * 로그인 직후: 로고는 자리에 그대로 둔 채 화면 전체가 부드럽게 나타난다.
 * (로그인 화면에서 날아온 아이콘을 앱이 다 나타날 때까지 같은 자리에 겹쳐 두었다가 걷어 냄)
 */
export function IntroReveal({
  active,
  logo,
  className,
  children,
}: {
  active: boolean;
  logo: LogoBox | null;
  className?: string;
  children: ReactNode;
}) {
  const [holdLogo, setHoldLogo] = useState(active && !!logo);

  useEffect(() => {
    if (!active) return;
    const t = window.setTimeout(() => setHoldLogo(false), FADE_DURATION * 1000 + 80);
    return () => window.clearTimeout(t);
  }, [active]);

  return (
    <>
      <motion.div
        className={className}
        initial={active ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: FADE_DURATION, ease: [0.25, 0.1, 0.25, 1] }}
      >
        {children}
      </motion.div>
      <AnimatePresence>
        {holdLogo && logo && (
          <motion.span
            aria-hidden
            className="pointer-events-none fixed z-[60] block text-text"
            style={{ left: logo.left, top: logo.top, width: logo.width, height: logo.height }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            <StackLogo className="block size-full" />
          </motion.span>
        )}
      </AnimatePresence>
    </>
  );
}
