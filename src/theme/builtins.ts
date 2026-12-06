import type { Theme } from './tokens.ts';

export const BRAND = '#4169FF';

export const LIGHT: Theme = {
  id: 'light',
  name: '라이트',
  scheme: 'light',
  builtIn: true,
  colors: {
    bg: '#FFFFFF',
    surface: '#F7F7F7',
    'surface-2': '#F0F0F0',
    sidebar: '#F7F7F7',
    border: '#E8E8E8',
    'border-strong': '#D6D6D6',
    text: '#141414',
    'text-muted': '#606060',
    'text-subtle': '#747474',
    accent: BRAND,
    'accent-hover': '#2D56F5',
    'accent-soft': '#ECF0FF',
    'on-accent': '#FFFFFF',
    success: '#17A35A',
    warning: '#D97A06',
    danger: '#E5484D',
  },
};

export const DARK: Theme = {
  id: 'dark',
  name: '다크',
  scheme: 'dark',
  builtIn: true,
  colors: {
    // 규칙: src/theme/rules.ts — 다크 모드는 '진하지 않게' (포인트 채도 ≤ 0.13, 순백·순흑 금지)
    bg: '#121212',
    surface: '#181818',
    'surface-2': '#202020',
    sidebar: '#151515',
    border: '#2A2A2A',
    'border-strong': '#3A3A3A',
    text: '#E3E3E3',
    'text-muted': '#A8A8A8',
    'text-subtle': '#808080',
    accent: '#83A1F3', // 브랜드 #4169FF 와 같은 색상각, 채도↓ 밝기↑
    'accent-hover': '#9AB5FB',
    'accent-soft': '#1D253D',
    'on-accent': '#101524', // 밝은 포인트 위에는 어두운 글자
    success: '#6ECF9A',
    warning: '#EDBB6A',
    danger: '#E88381',
  },
};

export const BUILT_IN_THEMES: readonly Theme[] = [LIGHT, DARK];
