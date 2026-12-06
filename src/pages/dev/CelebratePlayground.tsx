import { useState } from 'react';
import { PurchaseCelebration } from '@/features/shop/Celebration';
import { useShopItems, type ShopItem } from '@/features/shop/api';
import { TIER_LOOK, tierOf } from '@/features/shop/tiers';
import { cn } from '@/lib/cn';

/** 개발 전용: 상점 구매 연출을 물건마다 바로 틀어 보기 (/dev/celebrate) */
export function CelebratePlayground() {
  const items = useShopItems().data ?? [];
  const [item, setItem] = useState<ShopItem | null>(null);
  const kinds = [
    ['frame', '사진 꾸미기'],
    ['effect', '닉네임 효과'],
    ['title', '칭호'],
  ] as const;
  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-8">
      <h1 className="text-2xl font-semibold">구매 연출 미리 보기</h1>
      <p className="mt-1 text-sm text-text-muted">물건을 누르면 산 것처럼 연출이 나와요. (개발 서버에서만)</p>
      {kinds.map(([kind, label]) => (
        <section key={kind} className="mt-6">
          <h2 className="mb-2 text-[13px] font-medium text-text-subtle">{label}</h2>
          <div className="flex flex-wrap gap-2">
            {items
              .filter((i) => i.kind === kind)
              .map((i) => (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => setItem(i)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 py-2 text-[13px] transition-colors hover:bg-surface-2"
                >
                  <span className={cn('rounded-full px-1.5 text-[10px] font-bold', TIER_LOOK[tierOf(i.price)].chip)}>{TIER_LOOK[tierOf(i.price)].label}</span>
                  {i.name}
                </button>
              ))}
          </div>
        </section>
      ))}
      <PurchaseCelebration item={item} me={{ name: '마카롱', avatarUrl: null, titleText: '새벽 수다러' }} onClose={() => setItem(null)} />
    </div>
  );
}
