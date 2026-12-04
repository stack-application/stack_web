/**
 * 기본 제공 테마 색상 규칙.
 *
 * ⚠ 이 규칙은 Stack 이 제공하는 기본 테마(및 앞으로 추가할 기본 테마)에만 적용된다.
 *   사용자가 직접 만든/가져온 테마는 어떤 색이든 그대로 허용한다 (커스터마이징의 의미).
 *
 * 수치는 OKLCH 기준 — L: 밝기(0~1), C: 채도(0 = 무채색, 클수록 진함).
 * 대비는 WCAG 대비율 (본문 글자 최소 4.5).
 *
 * 다크 모드 핵심 원칙: "진하면 안 된다"
 *   어두운 배경 위의 고채도 색은 번져 보이고(할레이션) 오히려 잘 안 읽힌다.
 *   → 포인트/상태 색은 채도를 낮추고 밝기를 올린 파스텔 톤으로.
 *   → 순백 글자·순흑 배경도 금지 (눈부심, 대비 과다).
 */
import { contrast, hexToOklch } from './color.ts';
import type { ColorScheme, Theme, ThemeToken } from './tokens.ts';

interface TokenRule {
  /** 허용 밝기 범위 [최소, 최대] */
  l?: [number, number];
  /** 최대 채도 */
  maxC?: number;
}

interface ContrastRule {
  fg: ThemeToken;
  bg: ThemeToken;
  min: number;
  max?: number;
  why: string;
}

interface SchemeRules {
  tokens: Partial<Record<ThemeToken, TokenRule>>;
  contrast: ContrastRule[];
}

const POINT = ['accent', 'accent-hover', 'success', 'warning', 'danger'] as const;
const SURFACES = ['bg', 'surface', 'surface-2', 'sidebar'] as const;
const LINES = ['border', 'border-strong'] as const;
const TEXTS = ['text', 'text-muted', 'text-subtle'] as const;

const each = <K extends string>(keys: readonly K[], rule: TokenRule) =>
  Object.fromEntries(keys.map((k) => [k, rule])) as Record<K, TokenRule>;

export const THEME_RULES: Record<ColorScheme, SchemeRules> = {
  dark: {
    tokens: {
      // 표면: 거의 무채색, 순흑 금지
      ...each(SURFACES, { l: [0.16, 0.3], maxC: 0.015 }),
      ...each(LINES, { maxC: 0.02 }),
      ...each(TEXTS, { maxC: 0.02 }),
      // 본문 글자: 순백 금지 (눈부심)
      text: { l: [0, 0.93], maxC: 0.02 },
      // 포인트·상태 색: 진하지 않게 — 채도 0.13 이하, 밝기 0.70~0.84
      ...each(POINT, { l: [0.7, 0.84], maxC: 0.13 }),
      // 포인트 배경(선택/강조 영역): 은은하게
      'accent-soft': { l: [0.22, 0.32], maxC: 0.05 },
    },
    contrast: [
      { fg: 'text', bg: 'bg', min: 12, max: 16, why: '본문은 선명하되 과하지 않게' },
      { fg: 'text-muted', bg: 'bg', min: 6, why: '보조 글자도 편하게 읽혀야 함' },
      { fg: 'text-subtle', bg: 'bg', min: 4.5, why: '희미한 글자도 읽을 수 있어야 함' },
      { fg: 'text', bg: 'surface-2', min: 10, why: '호버/강조 표면 위 글자' },
      ...POINT.map((fg) => ({ fg, bg: 'bg' as const, min: 6, why: '포인트·상태 색이 배경에서 또렷하게' })),
      { fg: 'accent', bg: 'accent-soft', min: 4.5, why: '선택 영역 안의 포인트 글자' },
      { fg: 'on-accent', bg: 'accent', min: 4.5, why: '버튼 글자' },
      { fg: 'border', bg: 'bg', min: 1.2, why: '테두리가 보여야 함' },
    ],
  },
  light: {
    tokens: {
      ...each(SURFACES, { l: [0.94, 1], maxC: 0.015 }),
      ...each(LINES, { maxC: 0.02 }),
      ...each(TEXTS, { maxC: 0.03 }),
      ...each(POINT, { l: [0.5, 0.72], maxC: 0.24 }),
      'accent-soft': { l: [0.93, 0.98], maxC: 0.03 },
    },
    contrast: [
      { fg: 'text', bg: 'bg', min: 12, why: '본문은 선명하게' },
      { fg: 'text-muted', bg: 'bg', min: 5.5, why: '보조 글자' },
      { fg: 'text-subtle', bg: 'bg', min: 4.5, why: '희미한 글자도 읽을 수 있어야 함' },
      ...POINT.map((fg) => ({ fg, bg: 'bg' as const, min: 3, why: 'UI 요소 최소 대비 (WCAG 1.4.11)' })),
      // 브랜드 색 #4169FF 위 흰 글자 = 4.48 → 브랜드 색 유지를 위해 4.4 로 허용
      { fg: 'on-accent', bg: 'accent', min: 4.4, why: '버튼 글자 (브랜드 색 예외)' },
      { fg: 'border', bg: 'bg', min: 1.15, why: '테두리가 보여야 함' },
    ],
  },
};

export interface RuleViolation {
  token: ThemeToken;
  message: string;
}

/** 기본 테마가 규칙을 지키는지 검사. 사용자 테마에는 쓰지 않는다. */
export function checkThemeRules(theme: Theme): RuleViolation[] {
  const rules = THEME_RULES[theme.scheme];
  const out: RuleViolation[] = [];
  const f = (n: number) => n.toFixed(3);

  for (const [token, rule] of Object.entries(rules.tokens) as [ThemeToken, TokenRule][]) {
    const hex = theme.colors[token];
    if (hex.length !== 7) out.push({ token, message: `기본 테마는 불투명 색(#RRGGBB)만 사용 (${hex})` });
    const { l, c } = hexToOklch(hex);
    if (rule.maxC !== undefined && c > rule.maxC + 1e-3)
      out.push({ token, message: `채도 ${f(c)} > 최대 ${rule.maxC} (${hex}) — 너무 진함` });
    if (rule.l && (l < rule.l[0] - 1e-3 || l > rule.l[1] + 1e-3))
      out.push({ token, message: `밝기 ${f(l)} 이 범위 [${rule.l[0]}, ${rule.l[1]}] 밖 (${hex})` });
  }

  for (const r of rules.contrast) {
    const ratio = contrast(theme.colors[r.fg], theme.colors[r.bg]);
    if (ratio < r.min - 1e-3 || (r.max !== undefined && ratio > r.max + 1e-3))
      out.push({
        token: r.fg,
        message: `${r.fg} / ${r.bg} 대비 ${ratio.toFixed(2)} — 기준 ${r.min}${r.max ? `~${r.max}` : ' 이상'} (${r.why})`,
      });
  }
  return out;
}
