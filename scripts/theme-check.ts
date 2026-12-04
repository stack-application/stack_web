// 기본 테마 색상 규칙 검사: npm run theme:check (npm run build 시 자동 실행)
// 사용자 테마는 검사하지 않는다 — 규칙은 Stack 이 제공하는 기본 테마에만 적용.
import { readFileSync } from 'node:fs';
import { BUILT_IN_THEMES } from '../src/theme/builtins.ts';
import { checkThemeRules } from '../src/theme/rules.ts';

let failed = false;

for (const theme of BUILT_IN_THEMES) {
  const v = checkThemeRules(theme);
  if (v.length) {
    failed = true;
    console.error(`✗ 기본 테마 "${theme.name}" 가 색상 규칙을 어김:`);
    for (const x of v) console.error(`   - [${x.token}] ${x.message}`);
  } else console.log(`✓ ${theme.name}: 색상 규칙 통과`);
}

// index.css 의 폴백 변수(테마 적용 전 첫 화면)가 기본 테마와 같은지
const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8');
const blocks = { light: /:root \{([^}]*)\}/, dark: /:root\[data-scheme='dark'\] \{([^}]*)\}/ };
for (const theme of BUILT_IN_THEMES) {
  const body = css.match(blocks[theme.scheme])?.[1] ?? '';
  const vars = Object.fromEntries([...body.matchAll(/--c-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]!.toUpperCase()]));
  const diff = Object.entries(theme.colors).filter(([k, v]) => vars[k] !== v.toUpperCase());
  if (diff.length) {
    failed = true;
    console.error(`✗ index.css 폴백 값이 "${theme.name}" 와 다름: ${diff.map(([k, v]) => `${k}(${vars[k] ?? '없음'} → ${v})`).join(', ')}`);
  } else console.log(`✓ ${theme.name}: index.css 폴백 값 일치`);
}

if (failed) process.exit(1);
