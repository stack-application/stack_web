import { AnimatePresence, motion } from 'motion/react';
import { Sparkles } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { Layer } from '@/components/ui/Layer';
import { UserAvatar } from '@/components/UserAvatar';
import { EFFECT_CLASS } from '@/features/looks/catalog';
import { PointCoin3D } from '@/features/looks/icons3d';
import { TitleChip } from '@/features/looks/NameTag';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import type { ShopItem } from './api';
import { TIER_LOOK, tierOf } from './tiers';

const KIND_NAME = { frame: '테두리', effect: '닉네임 효과', title: '칭호' } as const;

/** 샀을 때: 물건이 가운데로 튀어나오고 동전 · 반짝이가 사방으로 퍼짐 → '착용했어요' */
export function PurchaseCelebration({
  item,
  me,
  onClose,
}: {
  item: ShopItem | null;
  me: { name: string; avatarUrl: string | null; titleText: string | null };
  onClose: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  return (
    <Layer>
      <AnimatePresence>
        {item && (
          <motion.div
            key={item.id}
            className="fixed inset-0 z-[80] grid place-items-center bg-bg/80 p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.18 } }}
            onClick={onClose}
            role="dialog"
            aria-modal
            aria-label={`${item.name} 획득`}
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full max-w-xs flex-col items-center rounded-3xl border border-border-strong bg-surface px-6 pt-8 pb-6 text-center"
              initial={{ scale: 0.7, y: 24, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: 'spring', stiffness: 380, damping: 22 }}
            >
              <motion.span
                className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide', TIER_LOOK[tierOf(item.price)].chip)}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring.snappy, delay: 0.15 }}
              >
                {TIER_LOOK[tierOf(item.price)].label} · 획득!
              </motion.span>
              <motion.div
                className="mt-6 grid h-28 place-items-center"
                initial={{ scale: 0.2, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.08 }}
              >
                {item.kind === 'frame' ? (
                  <UserAvatar name={me.name} url={me.avatarUrl} frame={item.id} className="size-24 text-[34px]" />
                ) : item.kind === 'effect' ? (
                  <span className={cn('name-fx text-[30px] font-bold', EFFECT_CLASS[item.id])}>{me.name}</span>
                ) : (
                  <TitleChip design={item.id} text={me.titleText || '나만의 칭호'} className="text-[26px]" />
                )}
              </motion.div>
              <motion.p
                className="mt-5 text-[18px] font-bold"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring.smooth, delay: 0.22 }}
              >
                ‘{item.name}’ {KIND_NAME[item.kind]}
              </motion.p>
              <motion.p
                className="mt-1 flex items-center gap-1 text-[13px] text-text-muted"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.3 }}
              >
                <Sparkles className="size-3.5 text-accent" />
                {item.kind === 'title' && !me.titleText ? '칭호 글자를 정하면 이름 옆에 보여요.' : '바로 착용했어요. 이름이 나오는 곳마다 보여요.'}
              </motion.p>
              <Button variant="primary" className="mt-6 w-full" onClick={onClose} data-autofocus>
                좋아요
              </Button>
            </motion.div>
            {/* 카드 위로 퍼짐 (카드에 가리지 않게) */}
            <Burst tier={tierOf(item.price)} />
          </motion.div>
        )}
      </AnimatePresence>
    </Layer>
  );
}

/** 가운데서 사방으로 퍼지는 동전 · 반짝이 (한 번) */
function Burst({ tier }: { tier: ReturnType<typeof tierOf> }) {
  const bits = useMemo(
    () =>
      Array.from({ length: tier === 'legend' ? 26 : 18 }, (_, i) => {
        const angle = (i / (tier === 'legend' ? 26 : 18)) * Math.PI * 2 + Math.random() * 0.4;
        const dist = 190 + Math.random() * 170;
        return {
          i,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          coin: i % 3 === 0,
          size: 8 + Math.random() * 10,
          delay: Math.random() * 0.12,
          spin: (Math.random() - 0.5) * 540,
        };
      }),
    [tier],
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-hidden">
      {bits.map((b) => (
        <motion.span
          key={b.i}
          className="absolute"
          initial={{ x: 0, y: 0, scale: 0.2, opacity: 1, rotate: 0 }}
          animate={{ x: b.x, y: b.y, scale: 1, opacity: [1, 1, 0], rotate: b.spin }}
          transition={{ duration: 1.3, delay: 0.05 + b.delay, ease: [0.2, 0.7, 0.3, 1], opacity: { duration: 1.3, times: [0, 0.6, 1], delay: 0.05 + b.delay } }}
        >
          {b.coin ? (
            <PointCoin3D className="size-5" />
          ) : (
            <span className={cn('block rounded-full', b.i % 2 ? 'bg-accent' : TIER_LOOK[tier].dot)} style={{ width: b.size * 0.6, height: b.size * 0.6 }} />
          )}
        </motion.span>
      ))}
    </div>
  );
}
