/**
 * 테마 색상 토큰. 사용자 지정 테마는 이 토큰 전부를 가진다.
 * CSS 에서는 --c-<토큰> 변수로, Tailwind 에서는 bg-<토큰> / text-<토큰> 등으로 쓴다.
 */
export const THEME_TOKENS = [
  { key: 'bg', label: '배경', group: '표면' },
  { key: 'surface', label: '카드 / 패널', group: '표면' },
  { key: 'surface-2', label: '강조 표면 / 호버', group: '표면' },
  { key: 'sidebar', label: '사이드바', group: '표면' },
  { key: 'border', label: '테두리', group: '표면' },
  { key: 'border-strong', label: '진한 테두리', group: '표면' },
  { key: 'text', label: '본문 글자', group: '글자' },
  { key: 'text-muted', label: '보조 글자', group: '글자' },
  { key: 'text-subtle', label: '희미한 글자', group: '글자' },
  { key: 'accent', label: '포인트 색', group: '포인트' },
  { key: 'accent-hover', label: '포인트 (호버)', group: '포인트' },
  { key: 'accent-soft', label: '포인트 배경', group: '포인트' },
  { key: 'on-accent', label: '포인트 위 글자', group: '포인트' },
  { key: 'success', label: '성공', group: '상태' },
  { key: 'warning', label: '경고', group: '상태' },
  { key: 'danger', label: '위험', group: '상태' },
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number]['key'];
export type ThemeColors = Record<ThemeToken, string>;
export type ColorScheme = 'light' | 'dark';

export interface Theme {
  id: string;
  name: string;
  scheme: ColorScheme;
  builtIn: boolean;
  colors: ThemeColors;
}
