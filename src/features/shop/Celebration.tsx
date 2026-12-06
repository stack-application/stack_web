import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/Button';
import { Layer } from '@/components/ui/Layer';
import { UserAvatar } from '@/components/UserAvatar';
import { EFFECT_CLASS } from '@/features/looks/catalog';
import { PointCoin3D } from '@/features/looks/icons3d';
import { TitleChip } from '@/features/looks/NameTag';
import { cn } from '@/lib/cn';
import type { ShopItem } from './api';
import { TIER_LOOK, tierOf, type Tier } from './tiers';

const KIND_NAME = { frame: '사진 꾸미기', effect: '닉네임 효과', title: '칭호' } as const;

/**
 * 순서 (한 단계가 끝나면 다음): 상자가 내려앉음 → 흔들림(점점 크게) → 꾹 눌림 → 펑! 뚜껑이 날아가고 색종이
 * → 상자는 아래로 사라지고 물건이 솟아오름 → 등급 도장 → 이름 → 안내 · 버튼. 튀는(바운스) 움직임 없음
 * 열리기 전에 누르면 상자를 부드럽게 치우고 바로 결과로 · 다 열린 뒤 누르면 닫힘
 */
export function PurchaseCelebration({
  item,
  me,
  onClose,
}: {
  item: ShopItem | null;
  me: { name: string; avatarUrl: string | null; titleText: string | null };
  onClose: () => void;
}) {
  return (
    <Layer>
      <AnimatePresence>{item && <Show key={item.id} item={item} me={me} onClose={onClose} />}</AnimatePresence>
    </Layer>
  );
}

const SMOOTH = { type: 'spring', bounce: 0, duration: 0.55 } as const;

function Show({ item, me, onClose }: { item: ShopItem; me: { name: string; avatarUrl: string | null; titleText: string | null }; onClose: () => void }) {
  const tier = tierOf(item.price);
  // open: 뚜껑이 열렸음(결과 단계) · skipped: 누르고 건너뜀(색종이 · 뚜껑 없이 바로 결과)
  const [open, setOpen] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [box, animateBox] = useAnimate<HTMLDivElement>();
  const stopped = useRef(false);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const el = box.current;
      if (!el) return;
      // 1. 내려앉기
      await animateBox(el, { y: [-70, 0], scale: [0.7, 1], opacity: [0, 1] }, SMOOTH);
      if (!alive || stopped.current) return;
      // 2. 흔들기 (점점 크게, 구간마다 부드럽게)
      await animateBox(el, { rotate: [0, -3, 3, -5, 5, -8, 8, -11, 11, 0] }, { duration: 1, ease: 'easeInOut' });
      if (!alive || stopped.current) return;
      // 3. 꾹 눌렸다가
      await animateBox(el, { scaleX: 1.12, scaleY: 0.86, y: 6 }, { duration: 0.16, ease: 'easeOut' });
      if (!alive || stopped.current) return;
      // 4. 펑 — 열림 (상자는 펴졌다가 아래로 사라짐)
      setOpen(true);
      await animateBox(el, { scaleX: 0.96, scaleY: 1.05, y: -6 }, { duration: 0.16, ease: 'easeOut' });
      if (!alive) return;
      await animateBox(el, { scaleX: 0.9, scaleY: 0.9, y: 40, opacity: 0 }, { duration: 0.45, ease: 'easeIn' });
    };
    void run();
    return () => {
      alive = false;
    };
  }, [animateBox, box]);

  const skip = () => {
    if (open) return onClose();
    stopped.current = true;
    setSkipped(true);
    setOpen(true);
    if (box.current) void animateBox(box.current, { opacity: 0, scale: 0.85, y: 20, rotate: 0 }, { duration: 0.25, ease: 'easeOut' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 결과가 나오는 때 (건너뛰면 더 빨리)
  const t = (sec: number) => (skipped ? Math.max(0, sec - 0.35) : sec);

  return (
    <motion.div
      className="fixed inset-0 z-[80] grid place-items-center overflow-hidden bg-bg/95 p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      onClick={skip}
      role="dialog"
      aria-modal
      aria-label={`${item.name} 획득`}
    >
      <div className="relative flex w-full max-w-sm flex-col items-center text-center">
        {/* 무대: 상자 · 물건 */}
        <div className="relative h-56 w-full">
          <GiftBox boxRef={box} tier={tier} open={open && !skipped} />
          {open && !skipped && <Confetti tier={tier} />}
          {open && <SpentCoin price={item.price} />}
          {open && (
            <motion.div
              className="absolute inset-x-0 bottom-10 grid place-items-center"
              initial={{ y: 60, scale: 0.4, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ ...SMOOTH, duration: 0.7, delay: t(0.2) }}
            >
              {/* 솟아오른 뒤 둥실 */}
              <motion.div animate={{ y: [0, -7, 0] }} transition={{ duration: 2.8, ease: 'easeInOut', repeat: Infinity, delay: t(1) }}>
                {item.kind === 'frame' ? (
                  <UserAvatar name={me.name} url={me.avatarUrl} frame={item.id} className="size-28 text-[40px]" />
                ) : item.kind === 'effect' ? (
                  <span className={cn('name-fx text-[34px] font-bold', EFFECT_CLASS[item.id])}>{me.name}</span>
                ) : (
                  <TitleChip design={item.id} text={me.titleText || '나만의 칭호'} className="text-[30px]" />
                )}
              </motion.div>
            </motion.div>
          )}
        </div>

        {/* 결과: 등급 도장 → 이름 (한 글자씩) → 안내 → 버튼 */}
        <div className="relative mt-2 min-h-48 w-full">
          <AnimatePresence>
            {!open && (
              <motion.p
                key="wait"
                className="absolute inset-x-0 top-10 text-[13px] text-text-subtle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.4, delay: 0.5 }}
              >
                두근두근… (누르면 바로 열어요)
              </motion.p>
            )}
          </AnimatePresence>
          {open && (
            <div className="flex flex-col items-center">
              <motion.span
                className={cn('rounded-lg border-2 border-current px-3 py-1 text-[13px] font-black tracking-wider', TIER_LOOK[tier].chip)}
                initial={{ scale: 1.9, rotate: -14, opacity: 0 }}
                animate={{ scale: 1, rotate: -6, opacity: 1 }}
                transition={{ duration: 0.28, ease: [0.3, 0, 0.2, 1], delay: t(0.7) }}
              >
                {TIER_LOOK[tier].label} 획득!
              </motion.span>
              <p className="mt-4 text-[22px] font-bold" aria-label={`‘${item.name}’ ${KIND_NAME[item.kind]}`}>
                {[...`‘${item.name}’`].map((ch, i) => (
                  <motion.span
                    key={i}
                    aria-hidden
                    className="inline-block whitespace-pre"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SMOOTH, duration: 0.4, delay: t(0.95) + i * 0.04 }}
                  >
                    {ch}
                  </motion.span>
                ))}
                <motion.span
                  aria-hidden
                  className="ml-1.5 text-[15px] font-semibold text-text-muted"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3, delay: t(1.05) + item.name.length * 0.04 }}
                >
                  {KIND_NAME[item.kind]}
                </motion.span>
              </p>
              <motion.p
                className="mt-1.5 flex items-center gap-1 text-[13px] text-text-muted"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SMOOTH, delay: t(1.3) }}
              >
                <Sparkles className="size-3.5 text-accent" />
                골라 뒀어요. 아래에서 저장하면 착용돼요.
              </motion.p>
              <motion.div
                className="mt-6 w-full max-w-60"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SMOOTH, delay: t(1.45) }}
              >
                <Button
                  variant="primary"
                  className="w-full"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  data-autofocus
                >
                  좋아요
                </Button>
              </motion.div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

/** 선물 상자: 몸통 + 뚜껑(따로 떼어 날림). 색은 등급 (index.css 의 .gift-*). 상자 전체 움직임은 부모가 boxRef 로 */
function GiftBox({ boxRef, tier, open }: { boxRef: RefObject<HTMLDivElement | null>; tier: Tier; open: boolean }) {
  const id = useMemo(() => Math.random().toString(36).slice(2, 8), []);
  return (
    <div
      ref={boxRef}
      className={cn('gift deco-palette absolute bottom-4 left-1/2 -ml-20 w-40 opacity-0', `gift-${tier}`)}
      style={{ transformOrigin: '50% 100%' }}
    >
      <svg viewBox="0 0 120 120" className="block w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={`b${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--gift-hi)" />
            <stop offset="1" stopColor="var(--gift-lo)" />
          </linearGradient>
        </defs>
        <rect x="20" y="54" width="80" height="58" rx="9" fill={`url(#b${id})`} />
        <rect x="53" y="54" width="14" height="58" fill="var(--ribbon)" />
        <rect x="53" y="54" width="14" height="58" fill="var(--ribbon-lo)" opacity="0.35" />
        <rect x="26" y="60" width="18" height="6" rx="3" fill="var(--deco-shine)" opacity="0.35" />
      </svg>
      {/* 뚜껑 + 리본: 열리면 비스듬히 튕겨 날아감 */}
      <motion.div
        className="absolute inset-0"
        style={{ transformOrigin: '50% 40%' }}
        animate={open ? { x: [0, 30, 56], y: [0, -110, -150], rotate: [0, 24, 40], opacity: [1, 1, 0] } : { x: 0, y: 0, rotate: 0, opacity: 1 }}
        transition={open ? { duration: 0.8, ease: 'easeOut', times: [0, 0.6, 1] } : { duration: 0 }}
      >
        <svg viewBox="0 0 120 120" className="block w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={`l${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--gift-hi)" />
              <stop offset="1" stopColor="var(--gift)" />
            </linearGradient>
          </defs>
          <rect x="13" y="38" width="94" height="22" rx="8" fill={`url(#l${id})`} />
          <rect x="53" y="38" width="14" height="22" fill="var(--ribbon)" />
          <rect x="20" y="42" width="22" height="5" rx="2.5" fill="var(--deco-shine)" opacity="0.45" />
          <ellipse cx="45" cy="30" rx="15" ry="9" transform="rotate(-25 45 30)" fill="var(--ribbon)" />
          <ellipse cx="75" cy="30" rx="15" ry="9" transform="rotate(25 75 30)" fill="var(--ribbon)" />
          <ellipse cx="45" cy="30" rx="7" ry="3.6" transform="rotate(-25 45 30)" fill="var(--ribbon-lo)" />
          <ellipse cx="75" cy="30" rx="7" ry="3.6" transform="rotate(25 75 30)" fill="var(--ribbon-lo)" />
          <circle cx="60" cy="35" r="7" fill="var(--ribbon)" />
          <ellipse cx="41" cy="26" rx="4" ry="2" transform="rotate(-25 41 26)" fill="var(--deco-shine)" opacity="0.55" />
        </svg>
      </motion.div>
    </div>
  );
}

const CONFETTI_COLORS = ['var(--deco-pink)', 'var(--deco-yellow)', 'var(--deco-leaf)', 'var(--deco-blue)', 'var(--deco-purple)', 'var(--deco-orange)'];

/** 상자에서 위로 솟았다가 흩어지며 떨어지는 색종이 · 동전 (등급이 높을수록 많이) */
function Confetti({ tier }: { tier: Tier }) {
  const count = { normal: 26, fine: 34, rare: 42, legend: 56 }[tier];
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const side = (Math.random() - 0.5) * 2;
        return {
          i,
          x: side * (120 + Math.random() * 150),
          up: 150 + Math.random() * 170,
          down: 220 + Math.random() * 160,
          spin: (Math.random() - 0.5) * 900,
          w: 6 + Math.random() * 6,
          h: 9 + Math.random() * 8,
          round: i % 4 === 0,
          coin: i % 7 === 0,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
          delay: Math.random() * 0.12,
          dur: 1.7 + Math.random() * 0.6,
        };
      }),
    [count],
  );
  return (
    <div aria-hidden className="deco-palette pointer-events-none absolute bottom-20 left-1/2 z-10 size-0">
      {bits.map((b) => (
        <motion.span
          key={b.i}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 0.4 }}
          animate={{ x: [0, b.x * 0.55, b.x], y: [0, -b.up, b.down], rotate: b.spin, opacity: [1, 1, 1, 0], scale: [0.4, 1, 1] }}
          transition={{
            duration: b.dur,
            delay: b.delay,
            x: { duration: b.dur, delay: b.delay, ease: 'easeOut' },
            y: { duration: b.dur, delay: b.delay, times: [0, 0.32, 1], ease: ['easeOut', 'easeIn'] },
            opacity: { duration: b.dur, delay: b.delay, times: [0, 0.4, 0.82, 1] },
            scale: { duration: b.dur, delay: b.delay, times: [0, 0.2, 1] },
          }}
        >
          {b.coin ? (
            <PointCoin3D className="size-6" />
          ) : (
            <span
              className={cn('block', b.round ? 'rounded-full' : 'rounded-[2px]')}
              style={{ width: b.w, height: b.round ? b.w : b.h, background: b.color }}
            />
          )}
        </motion.span>
      ))}
    </div>
  );
}

/** 쓴 포인트가 동전과 함께 위로 떠오르며 사라짐 */
function SpentCoin({ price }: { price: number }) {
  return (
    <motion.div
      className="pointer-events-none absolute top-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 py-1 text-[13px] font-bold tabular-nums"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: [0, 1, 1, 0], y: [14, 0, -6, -18] }}
      transition={{ duration: 1.9, times: [0, 0.15, 0.75, 1], delay: 0.1 }}
    >
      <PointCoin3D className="size-5" />-{price.toLocaleString('ko-KR')}
    </motion.div>
  );
}
