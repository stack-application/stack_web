import { AnimatePresence, motion } from 'motion/react';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { ANIMATED_EFFECTS, ANIMATED_TITLES, BADGE_INFO, BADGE_LOOK, EFFECT_CLASS, titleLook } from './catalog';
import { useLooks } from './looks';
import { pauseOffscreen } from './offscreen';

/**
 * 이름 + 닉네임 효과 + 기념 배지 (+ 칭호). 이름이 나오는 곳마다 이것으로.
 * - title: 칭호도 (프로필 · 글 · 댓글 머리처럼 자리가 있는 곳)
 * - badges: 배지 (기본 켬)
 */
export function NameTag({
  userId,
  name,
  className,
  nameClassName,
  title = false,
  badges = true,
}: {
  userId: string | null | undefined;
  name: string;
  className?: string;
  nameClassName?: string;
  title?: boolean;
  badges?: boolean;
}) {
  const looks = useLooks(userId);
  const fx = looks.effect ? EFFECT_CLASS[looks.effect] : undefined;
  return (
    <span className={cn('inline-flex max-w-full min-w-0 items-center gap-1 align-bottom', className)}>
      <span
        ref={looks.effect && ANIMATED_EFFECTS.has(looks.effect) ? pauseOffscreen : undefined}
        className={cn('min-w-0 truncate', fx && `name-fx ${fx}`, nameClassName)}
      >
        {name}
      </span>
      {badges && <BadgeRow ids={looks.badges} />}
      {title && <TitleChip design={looks.title} text={looks.titleText} />}
    </span>
  );
}

/** 기념 배지 아이콘 줄 (누르거나 올리면 이름) */
export function BadgeRow({ ids, size = 'sm' }: { ids: string[]; size?: 'sm' | 'lg' }) {
  const known = ids.filter((id) => BADGE_LOOK[id]);
  return (
    <AnimatePresence initial={false}>
      {known.map((id) => {
        const look = BADGE_LOOK[id]!;
        const info = BADGE_INFO[id];
        const Icon = look.icon;
        return (
          <motion.span
            key={id}
            className="inline-flex shrink-0"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={spring.snappy}
          >
            <Tooltip label={info ? `${info.name} · ${info.description}` : id} side="top">
              <span role="img" aria-label={`${info?.name ?? id} 배지`} className="inline-grid shrink-0">
                <Icon className={size === 'lg' ? 'size-7' : 'size-[1.25em] min-h-4 min-w-4'} />
              </span>
            </Tooltip>
          </motion.span>
        );
      })}
    </AnimatePresence>
  );
}

/** 칭호: 직접 정한 글자 + 상점에서 산 디자인 (앞 아이콘 · 바탕 · 움직임). 디자인이나 글자가 없으면 안 보임 */
export function TitleChip({ design, text, className }: { design: string | null; text: string | null; className?: string }) {
  const show = !!design && !!text;
  const look = design ? titleLook(design) : null;
  const Icon = look?.icon;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {show && look && Icon && (
        <motion.span
          key={`${design}|${text}`}
          ref={ANIMATED_TITLES.has(design) ? pauseOffscreen : undefined}
          className={cn('title-chip', look.className, className)}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={spring.snappy}
        >
          {/* 움직임은 감싼 span 에 (svg 자체에 transform 애니메이션을 주면 합성이 안 돼 매 프레임 다시 그림) */}
          <span className="title-icon" aria-hidden>
            <Icon strokeWidth={2.4} />
          </span>
          <span className="title-text">{text}</span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
