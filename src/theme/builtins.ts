import type { Theme } from './tokens.ts';

export const BRAND = '#4169FF';

export const LIGHT: Theme = {
  id: 'light',
  name: '라이트',
  scheme: 'light',
  builtIn: true,
  colors: {
    bg: '#FFFFFF',
    surface: '#F7F8FA',
    'surface-2': '#EEF0F4',
    sidebar: '#F7F8FA',
    border: '#E6E8EE',
    'border-strong': '#D2D6DF',
    text: '#111318',
    'text-muted': '#5B6170',
    'text-subtle': '#6F7482',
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
    bg: '#101214',
    surface: '#16181C',
    'surface-2': '#1E2025',
    sidebar: '#131518',
    border: '#272A30',
    'border-strong': '#373A42',
    text: '#E1E3E7',
    'text-muted': '#A4A8B1',
    'text-subtle': '#7C808A',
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
