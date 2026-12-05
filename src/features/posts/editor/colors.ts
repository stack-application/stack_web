/**
 * 글자 색 · 배경 색 (정해진 몇 가지만). 값은 CSS 변수라서 라이트 · 다크 테마에 맞춰 바뀜
 * (src/styles/index.css 의 --pc-* · --pb-*). 글에는 이 값 그대로 저장되고, 보기 전에 이 목록에 있는 것만 남김.
 */
export const PALETTE = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export type PaletteColor = (typeof PALETTE)[number];
export const COLOR_NAME: Record<PaletteColor, string> = {
  gray: '회색',
  brown: '갈색',
  orange: '주황',
  yellow: '노랑',
  green: '초록',
  blue: '파랑',
  purple: '보라',
  pink: '분홍',
  red: '빨강',
};
export const textColor = (c: PaletteColor) => `var(--pc-${c})`;
export const bgColor = (c: PaletteColor) => `var(--pb-${c})`;

const TEXT = new Set<string>(PALETTE.map(textColor));
const BG = new Set<string>(PALETTE.map(bgColor));
export const isTextColor = (v: unknown) => typeof v === 'string' && TEXT.has(v);
export const isBgColor = (v: unknown) => typeof v === 'string' && BG.has(v);

export const ALIGNS = ['left', 'center', 'right'] as const;
export type Align = (typeof ALIGNS)[number];
export const isAlign = (v: unknown): v is Align => typeof v === 'string' && (ALIGNS as readonly string[]).includes(v);
