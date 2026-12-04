import * as z from 'zod/mini';
import { THEME_TOKENS, type Theme, type ThemeToken } from './tokens';

/** #RRGGBB 또는 #RRGGBBAA 만 허용 → CSS 변수로 주입해도 다른 CSS 를 끼워 넣을 수 없음 */
export const hexColor = z.string().check(z.regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, '색상은 #RRGGBB 형식이어야 합니다'));

const colorsShape = Object.fromEntries(THEME_TOKENS.map((t) => [t.key, hexColor])) as Record<ThemeToken, typeof hexColor>;

export const themeColorsSchema = z.strictObject(colorsShape);

/** 내보내기/가져오기 파일 형식 */
export const themeFileSchema = z.strictObject({
  $schema: z.optional(z.literal('stack-theme')),
  version: z.literal(1),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(40)),
  scheme: z.enum(['light', 'dark']),
  colors: themeColorsSchema,
});

export type ThemeFile = z.infer<typeof themeFileSchema>;

export const MAX_THEME_FILE_BYTES = 16 * 1024;

export function toThemeFile(theme: Theme): ThemeFile {
  return { $schema: 'stack-theme', version: 1, name: theme.name, scheme: theme.scheme, colors: { ...theme.colors } };
}
