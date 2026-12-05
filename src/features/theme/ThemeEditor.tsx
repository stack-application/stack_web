import { Moon, Sun } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { Dialog } from '@/components/ui/Dialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/lib/cn';
import { DARK, LIGHT } from '@/theme/builtins';
import { useThemeStore, type ThemeChoice } from '@/theme/store';
import { THEME_TOKENS, type Theme, type ThemeToken } from '@/theme/tokens';
import { ThemePreview } from './ThemePreview';
import { Tooltip } from '@/components/ui/Tooltip';

const HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const GROUPS = [...new Set(THEME_TOKENS.map((t) => t.group))];

/**
 * 테마 편집: 고치는 즉시 앱 전체에 반영 (편집하는 동안 이 테마를 적용해 둠).
 * 취소하면 열기 전 상태(색·이름·적용 중이던 테마)로 되돌린다. 새로 만들던 테마면 지운다.
 */
export function ThemeEditor({ themeId, isNew = false, onClose }: { themeId: string | null; isNew?: boolean; onClose: () => void }) {
  const theme = useThemeStore((s) => s.customThemes.find((t) => t.id === themeId) ?? null);
  const updateTheme = useThemeStore((s) => s.updateTheme);
  const setChoice = useThemeStore((s) => s.setChoice);
  const snapshot = useRef<{ theme: Theme; choice: ThemeChoice } | null>(null);

  // 열릴 때: 되돌리기용 스냅샷 저장 + 편집 중인 테마를 적용
  useEffect(() => {
    if (!themeId) return;
    const st = useThemeStore.getState();
    const t = st.customThemes.find((x) => x.id === themeId);
    if (!t) return;
    snapshot.current = { theme: structuredClone(t), choice: st.choice };
    st.setChoice(themeId);
  }, [themeId]);

  const cancel = () => {
    const s = snapshot.current;
    if (s) {
      setChoice(s.choice);
      // 새로 만들던 테마면 지우고, 기존 테마면 열기 전 상태로
      if (isNew) useThemeStore.getState().deleteTheme(s.theme.id);
      else updateTheme(s.theme.id, { name: s.theme.name, scheme: s.theme.scheme, colors: s.theme.colors });
    }
    snapshot.current = null;
    onClose();
  };

  return (
    <Dialog open={!!theme} onClose={cancel} title="테마 편집" wide>
      {theme && (
        <EditorBody
          theme={theme}
          onChange={(patch) => updateTheme(theme.id, patch)}
          onCancel={cancel}
          onDone={() => {
            snapshot.current = null;
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}

function EditorBody({
  theme,
  onChange,
  onCancel,
  onDone,
}: {
  theme: Theme;
  onChange: (patch: Partial<Pick<Theme, 'name' | 'scheme'>> & { colors?: Partial<Theme['colors']> }) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const nameId = useId();
  return (
    <div className="flex flex-col gap-5">
      <ThemePreview colors={theme.colors} className="h-28 rounded-xl border border-border" />

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label htmlFor={nameId} className="mb-1.5 block text-sm font-medium">
            이름
          </label>
          <input
            id={nameId}
            value={theme.name}
            maxLength={40}
            onChange={(e) => onChange({ name: e.target.value })}
            onBlur={(e) => !e.target.value.trim() && onChange({ name: '내 테마' })}
            className="h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[15px] outline-none transition-colors focus:border-accent"
          />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium">바탕</span>
          <SegmentedControl
            label="바탕"
            value={theme.scheme}
            onChange={(scheme) => onChange({ scheme })}
            segments={[
              { value: 'light', label: '밝게', icon: <Sun className="size-3.5" /> },
              { value: 'dark', label: '어둡게', icon: <Moon className="size-3.5" /> },
            ]}
          />
        </div>
      </div>

      {GROUPS.map((group) => (
        <section key={group}>
          <h3 className="mb-2 text-xs font-medium text-text-subtle">{group}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {THEME_TOKENS.filter((t) => t.group === group).map((t) => (
              <ColorField key={t.key} token={t.key} label={t.label} value={theme.colors[t.key]} onChange={(v) => onChange({ colors: { [t.key]: v } })} />
            ))}
          </div>
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <span className="text-xs text-text-subtle">기본 색으로 되돌리기</span>
        <Button className="h-8 px-2.5 text-xs" icon={<Sun className="size-3.5" />} onClick={() => onChange({ colors: LIGHT.colors, scheme: 'light' })}>
          라이트
        </Button>
        <Button className="h-8 px-2.5 text-xs" icon={<Moon className="size-3.5" />} onClick={() => onChange({ colors: DARK.colors, scheme: 'dark' })}>
          다크
        </Button>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onCancel}>
            취소
          </Button>
          <Button variant="primary" onClick={onDone}>
            완료
          </Button>
        </div>
      </div>
    </div>
  );
}

/** 색 하나: 색 편집기(견본 누르기) + HEX 입력 */
function ColorField({ token, label, value, onChange }: { token: ThemeToken; label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value.toUpperCase());
  useEffect(() => setText(value.toUpperCase()), [value]);
  const valid = HEX.test(text);

  const commitText = () => {
    const v = text.startsWith('#') ? text : `#${text}`;
    if (HEX.test(v)) onChange(v.toUpperCase());
    else setText(value.toUpperCase());
  };

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border bg-bg p-1.5 pr-2">
      <ColorPicker value={value} onChange={onChange} label={label} />
      <Tooltip label={token} side="top" className="min-w-0 flex-1">
        <label htmlFor={id} className="min-w-0 flex-1 truncate text-[13px]">
          {label}
        </label>
      </Tooltip>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value.trim())}
        onBlur={commitText}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
        spellCheck={false}
        maxLength={9}
        className={cn(
          'h-7 w-[86px] rounded-md border bg-surface px-2 text-xs uppercase outline-none transition-colors',
          valid ? 'border-border focus:border-accent' : 'border-danger',
        )}
      />
    </div>
  );
}
