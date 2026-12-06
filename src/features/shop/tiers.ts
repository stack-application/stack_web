/** 상점 물건 등급 (가격으로): 카드 · 획득 연출 색 — 테마 토큰만 */
export type Tier = 'normal' | 'fine' | 'rare' | 'legend';

export const tierOf = (price: number): Tier => (price >= 2500 ? 'legend' : price >= 1500 ? 'rare' : price >= 500 ? 'fine' : 'normal');

export const TIER_LOOK: Record<Tier, { label: string; chip: string; stage: string; ring: string; dot: string }> = {
  normal: { label: '일반', chip: 'bg-surface-2 text-text-muted', stage: 'bg-surface-2/50', ring: 'border-border', dot: 'bg-text-subtle' },
  fine: {
    label: '고급',
    chip: 'bg-accent-soft text-accent',
    stage: 'bg-[color-mix(in_srgb,var(--c-accent)_8%,transparent)]',
    ring: 'border-[color-mix(in_srgb,var(--c-accent)_30%,var(--c-border))]',
    dot: 'bg-accent',
  },
  rare: {
    label: '희귀',
    chip: 'bg-[color-mix(in_srgb,var(--c-success)_16%,transparent)] text-success',
    stage: 'bg-[color-mix(in_srgb,var(--c-success)_9%,transparent)]',
    ring: 'border-[color-mix(in_srgb,var(--c-success)_35%,var(--c-border))]',
    dot: 'bg-success',
  },
  legend: {
    label: '전설',
    chip: 'bg-[color-mix(in_srgb,var(--c-warning)_18%,transparent)] text-warning',
    stage: 'bg-[color-mix(in_srgb,var(--c-warning)_10%,transparent)]',
    ring: 'border-[color-mix(in_srgb,var(--c-warning)_45%,var(--c-border))]',
    dot: 'bg-warning',
  },
};
