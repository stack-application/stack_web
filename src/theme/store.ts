import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { prettifyError } from 'zod/mini';
import { BUILT_IN_THEMES, DARK, LIGHT } from './builtins';
import { MAX_THEME_FILE_BYTES, themeColorsSchema, themeFileSchema, toThemeFile } from './schema';
import type { ColorScheme, Theme, ThemeColors } from './tokens';

/** 'system' = OS 설정에 따라 기본 라이트/다크 자동 전환 */
export type ThemeChoice = 'system' | string;

interface ThemeState {
  choice: ThemeChoice;
  customThemes: Theme[];
  setChoice: (choice: ThemeChoice) => void;
  createTheme: (base: Theme, name?: string) => Theme;
  updateTheme: (id: string, patch: Partial<Pick<Theme, 'name' | 'scheme'>> & { colors?: Partial<ThemeColors> }) => void;
  deleteTheme: (id: string) => void;
  exportTheme: (id: string) => string;
  importTheme: (json: string) => Theme;
}

const newId = () => `custom-${crypto.randomUUID()}`;

export function findTheme(id: string, customs: Theme[]): Theme | undefined {
  return BUILT_IN_THEMES.find((t) => t.id === id) ?? customs.find((t) => t.id === id);
}

export function resolveTheme(choice: ThemeChoice, customs: Theme[], systemScheme: ColorScheme): Theme {
  if (choice === 'system') return systemScheme === 'dark' ? DARK : LIGHT;
  return findTheme(choice, customs) ?? (systemScheme === 'dark' ? DARK : LIGHT);
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      choice: 'system',
      customThemes: [],

      setChoice: (choice) => set({ choice }),

      createTheme: (base, name) => {
        const theme: Theme = {
          id: newId(),
          name: (name ?? `${base.name} 복사본`).slice(0, 40),
          scheme: base.scheme,
          builtIn: false,
          colors: { ...base.colors },
        };
        set((s) => ({ customThemes: [...s.customThemes, theme] }));
        return theme;
      },

      updateTheme: (id, patch) =>
        set((s) => ({
          customThemes: s.customThemes.map((t) => {
            if (t.id !== id) return t;
            const colors = themeColorsSchema.parse({ ...t.colors, ...patch.colors });
            return { ...t, ...patch, name: (patch.name ?? t.name).slice(0, 40), colors };
          }),
        })),

      deleteTheme: (id) => {
        if (BUILT_IN_THEMES.some((t) => t.id === id)) throw new Error('기본 테마는 삭제할 수 없습니다.');
        set((s) => ({
          customThemes: s.customThemes.filter((t) => t.id !== id),
          choice: s.choice === id ? 'system' : s.choice,
        }));
      },

      exportTheme: (id) => {
        const theme = findTheme(id, get().customThemes);
        if (!theme) throw new Error('테마를 찾을 수 없습니다.');
        return JSON.stringify(toThemeFile(theme), null, 2);
      },

      importTheme: (json) => {
        if (new Blob([json]).size > MAX_THEME_FILE_BYTES) throw new Error('테마 파일이 너무 큽니다.');
        let data: unknown;
        try {
          data = JSON.parse(json);
        } catch {
          throw new Error('올바른 JSON 파일이 아닙니다.');
        }
        const parsed = themeFileSchema.safeParse(data);
        if (!parsed.success) throw new Error('Stack 테마 형식이 아닙니다: ' + prettifyError(parsed.error));
        const { name, scheme, colors } = parsed.data;
        const theme: Theme = { id: newId(), builtIn: false, name, scheme, colors };
        set((s) => ({ customThemes: [...s.customThemes, theme] }));
        return theme;
      },
    }),
    {
      name: 'stack:theme',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ choice: s.choice, customThemes: s.customThemes }),
      // localStorage 는 사용자가 조작할 수 있으므로 복원할 때도 검증
      merge: (persisted, current) => {
        const p = persisted as Partial<ThemeState> | undefined;
        const customThemes = Array.isArray(p?.customThemes)
          ? p.customThemes.filter(
              (t): t is Theme =>
                typeof t?.id === 'string' &&
                t.id.startsWith('custom-') &&
                typeof t.name === 'string' &&
                (t.scheme === 'light' || t.scheme === 'dark') &&
                themeColorsSchema.safeParse(t.colors).success,
            ).map((t) => ({ ...t, builtIn: false, name: t.name.slice(0, 40) }))
          : [];
        const choice = typeof p?.choice === 'string' ? p.choice : 'system';
        return { ...current, customThemes, choice };
      },
    },
  ),
);
