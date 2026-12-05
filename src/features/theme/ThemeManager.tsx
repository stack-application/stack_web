import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Copy, Download, Ellipsis, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { AutoHeight } from '@/components/ui/AutoHeight';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { IconButton } from '@/components/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu';
import { toast } from '@/components/ui/Toaster';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { BUILT_IN_THEMES, DARK, LIGHT } from '@/theme/builtins';
import { useThemeStore, type ThemeChoice } from '@/theme/store';
import type { Theme } from '@/theme/tokens';
import { useActiveTheme } from '@/theme/useThemeSync';
import { ThemeEditor } from './ThemeEditor';
import { SystemPreview, ThemePreview } from './ThemePreview';

/** 파일 이름에 쓸 수 있게 */
const fileSlug = (name: string) => name.trim().replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) || 'theme';

function download(name: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `stack-theme-${fileSlug(name)}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 설정 > 테마: 기본 테마(삭제 불가) + 내 테마 (만들기 · 편집 · 복제 · 삭제),
 * JSON 파일로 내보내기 / 가져오기 (파일 선택 또는 끌어다 놓기)
 */
export function ThemeManager() {
  const choice = useThemeStore((s) => s.choice);
  const customs = useThemeStore((s) => s.customThemes);
  const { setChoice, createTheme, deleteTheme, exportTheme, importTheme } = useThemeStore.getState();
  const active = useActiveTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<{ id: string; isNew: boolean } | null>(null);
  const [deleting, setDeleting] = useState<Theme | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const create = () => {
    const t = createTheme(active, `${active.name} 변형`); // 지금 보고 있는 테마를 바탕으로
    setEditing({ id: t.id, isNew: true });
  };

  const duplicate = (t: Theme) => {
    const copy = createTheme(t, `${t.name} 복사본`);
    setChoice(copy.id);
    toast(`‘${t.name}’ 을(를) 복제했어요`, 'success');
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const t = importTheme(await file.text());
      setChoice(t.id);
      toast(`‘${t.name}’ 테마를 가져왔어요`, 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    }
  };

  const items: { id: ThemeChoice; theme: Theme | null }[] = [
    { id: 'system', theme: null },
    ...BUILT_IN_THEMES.map((t) => ({ id: t.id, theme: t })),
    ...customs.map((t) => ({ id: t.id, theme: t })),
  ];

  return (
    <section
      className={cn(
        'rounded-2xl border bg-surface p-5 transition-colors duration-200',
        dragOver ? 'border-accent' : 'border-border',
      )}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void importFile(e.dataTransfer.files?.[0]);
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">테마</h2>
          <p className="mt-0.5 text-sm text-text-muted">기본 테마를 쓰거나, 색을 직접 골라 나만의 테마를 만들 수 있어요.</p>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button className="h-8 px-3 text-[13px]" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
            가져오기
          </Button>
          <Button variant="primary" className="h-8 px-3 text-[13px]" icon={<Plus className="size-3.5" />} onClick={create}>
            새 테마
          </Button>
        </div>
      </div>

      <LayoutGroup id="theme-list">
        {/* 카드가 추가·삭제돼도 높이가 부드럽게 바뀜. 선택 테두리(-3px)가 잘리지 않게 안쪽 여백 */}
        <div className="mt-2.5">
        <AutoHeight className="-mx-1.5 px-1.5 pt-1.5 pb-2">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map(({ id, theme }) => (
              <motion.li
                key={id}
                layout
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={spring.smooth}
              >
                <ThemeCard
                  id={id}
                  theme={theme}
                  selected={choice === id}
                  onSelect={() => setChoice(id)}
                  onEdit={theme && !theme.builtIn ? () => setEditing({ id: theme.id, isNew: false }) : undefined}
                  onDuplicate={theme ? () => duplicate(theme) : undefined}
                  onExport={theme ? () => download(theme.name, exportTheme(theme.id)) : undefined}
                  onDelete={theme && !theme.builtIn ? () => setDeleting(theme) : undefined}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        </AutoHeight>
        </div>
      </LayoutGroup>

      <AnimatePresence initial={false}>
        {dragOver && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring.smooth}
            className="overflow-hidden pt-3 text-center text-sm text-accent"
          >
            놓으면 테마를 가져와요
          </motion.p>
        )}
      </AnimatePresence>

      <ThemeEditor themeId={editing?.id ?? null} isNew={editing?.isNew} onClose={() => setEditing(null)} />

      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="테마를 삭제할까요?"
        description={deleting ? `‘${deleting.name}’ 테마가 사라져요. 필요하면 먼저 내보내 두세요.` : undefined}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>
            취소
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (deleting) {
                deleteTheme(deleting.id);
                toast(`‘${deleting.name}’ 테마를 삭제했어요`);
              }
              setDeleting(null);
            }}
          >
            삭제
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

function ThemeCard({
  id,
  theme,
  selected,
  onSelect,
  onEdit,
  onDuplicate,
  onExport,
  onDelete,
}: {
  id: ThemeChoice;
  theme: Theme | null;
  selected: boolean;
  onSelect: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onExport?: () => void;
  onDelete?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const name = theme ? theme.name : '시스템 설정';
  const kind = !theme ? '기기 설정을 따라가요' : theme.builtIn ? '기본 테마' : '내 테마';
  const run = (fn?: () => void) => () => {
    setMenu(false);
    fn?.();
  };

  return (
    <div className="group relative">
      <motion.button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`${name} 테마 적용`}
        whileTap={{ scale: 0.98 }}
        transition={spring.snappy}
        className="relative block w-full rounded-xl text-left outline-offset-2"
      >
        {/* 선택 테두리는 미리보기 그림만 감쌈 (아래 글자에 걸리지 않게) */}
        <span className="relative block">
          <span className="relative block overflow-hidden rounded-xl border border-border">
            {theme ? (
              <ThemePreview colors={theme.colors} className="h-20" />
            ) : (
              <SystemPreview light={LIGHT.colors} dark={DARK.colors} className="h-20" />
            )}
          </span>
          {selected && (
            <motion.span
              layoutId="theme-selected"
              className="pointer-events-none absolute -inset-[3px] rounded-[15px] border-2 border-accent"
              transition={spring.snappy}
            />
          )}
        </span>
        <span className={cn('mt-2.5 block truncate pr-8 text-[13px] font-medium leading-5 transition-colors duration-200', selected && 'text-accent')}>
          {name}
        </span>
        <span className="block truncate pr-8 text-xs leading-[18px] text-text-subtle">{kind}</span>
      </motion.button>

      {id !== 'system' && (
        <>
          <IconButton
            ref={menuRef}
            aria-label={`${name} 메뉴`}
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
            className="absolute right-0 bottom-1 size-7"
          >
            <Ellipsis className="size-4" />
          </IconButton>
          <Menu open={menu} onClose={() => setMenu(false)} anchor={menuRef} placement="bottom-end" width={200} label={`${name} 메뉴`}>
            {onEdit && (
              <MenuItem icon={<Pencil className="size-4" />} onSelect={run(onEdit)}>
                편집
              </MenuItem>
            )}
            <MenuItem icon={<Copy className="size-4" />} onSelect={run(onDuplicate)}>
              복제해서 새로 만들기
            </MenuItem>
            <MenuItem icon={<Download className="size-4" />} onSelect={run(onExport)}>
              JSON 으로 내보내기
            </MenuItem>
            {onDelete && (
              <>
                <MenuSeparator />
                <MenuItem danger icon={<Trash2 className="size-4" />} onSelect={run(onDelete)}>
                  삭제
                </MenuItem>
              </>
            )}
          </Menu>
        </>
      )}
    </div>
  );
}
