import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react';
import { Ban, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Collapse } from '@/components/ui/Collapse';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { IconFinder } from '@/features/icons/IconPicker';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { Switch } from '@/features/widgets/inspector/fields';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import type { Board, Prefix, PrefixColor } from '../boards/api';
import { PrefixChip } from '../boards/PrefixChip';

const COLORS: { value: PrefixColor; label: string }[] = [
  { value: 'gray', label: '회색' },
  { value: 'accent', label: '기본' },
  { value: 'blue', label: '파랑' },
  { value: 'green', label: '초록' },
  { value: 'yellow', label: '노랑' },
  { value: 'orange', label: '주황' },
  { value: 'red', label: '빨강' },
  { value: 'pink', label: '분홍' },
  { value: 'purple', label: '보라' },
  { value: 'brown', label: '갈색' },
];
const MAX = 20;

/** 게시판 설정 — 말머리 목록 (이름 · 아이콘 · 색 · 순서) · 글 올릴 때 꼭 고르기 */
export function PrefixesField({ b, set }: { b: Board; set: (patch: Partial<Board>) => void }) {
  const list = b.prefixes;
  const update = (id: string, patch: Partial<Prefix>) => set({ prefixes: list.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const add = () => set({ prefixes: [...list, { id: crypto.randomUUID(), name: '', icon: '', color: COLORS[list.length % COLORS.length]!.value }] });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="text-text-muted">말머리 (선택)</span>
        <span className="text-[11px] text-text-subtle tabular-nums">
          {list.length}/{MAX}
        </span>
      </div>
      {/* 간격은 줄 안쪽 아래 여백으로 (사이 간격이면 빠질 때 툭 붙음) */}
      <Reorder.Group axis="y" values={list} onReorder={(v) => set({ prefixes: v })} className="flex flex-col">
        <AnimatePresence initial={false}>
          {list.map((x) => (
            <Row key={x.id} x={x} onChange={(patch) => update(x.id, patch)} onRemove={() => set({ prefixes: list.filter((y) => y.id !== x.id) })} />
          ))}
        </AnimatePresence>
      </Reorder.Group>
      <button
        type="button"
        onClick={add}
        disabled={list.length >= MAX}
        className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus className="size-4" />
        말머리 추가
      </button>
      <AnimatePresence initial={false}>
        {list.length > 0 && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <div className="flex flex-col gap-2.5 pt-1">
              <Switch
                checked={b.prefixRequired}
                onChange={(prefixRequired) => set({ prefixRequired })}
                label="글 올릴 때 꼭 고르기"
                description="끄면 말머리 없이도 올릴 수 있어요."
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-text-subtle">미리 보기</span>
                <AnimatePresence initial={false} mode="popLayout">
                  {list
                    .filter((x) => x.name.trim())
                    .map((x) => (
                      <motion.span
                        key={x.id}
                        layout="position"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={spring.snappy}
                        className="inline-flex"
                      >
                        <PrefixChip prefix={{ ...x, name: x.name.trim() }} />
                      </motion.span>
                    ))}
                </AnimatePresence>
              </div>
            </div>
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  );
}

function Row({ x, onChange, onRemove }: { x: Prefix; onChange: (patch: Partial<Prefix>) => void; onRemove: () => void }) {
  const controls = useDragControls();
  const iconRef = useRef<HTMLButtonElement>(null);
  const colorRef = useRef<HTMLButtonElement>(null);
  const [iconOpen, setIconOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  return (
    <Reorder.Item
      value={x}
      dragListener={false}
      dragControls={controls}
      // 생기고 빠질 때 실제 높이로 (아래 줄 · 버튼이 부드럽게 따라옴)
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={spring.smooth}
      className="relative overflow-hidden"
    >
      <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-border bg-bg p-1">
        <button
          type="button"
          aria-label="끌어서 순서 바꾸기"
          onPointerDown={(e) => controls.start(e)}
          className="grid h-7 w-5 shrink-0 cursor-grab touch-none place-items-center text-text-subtle active:cursor-grabbing"
        >
          <GripVertical className="size-3.5" />
        </button>
        <Tooltip label="아이콘" side="top">
          <button
            ref={iconRef}
            type="button"
            aria-label="말머리 아이콘"
            onClick={() => setIconOpen((v) => !v)}
            data-tone={x.color}
            className="grid size-7 shrink-0 place-items-center rounded-md bg-[color-mix(in_srgb,var(--tone)_15%,transparent)] text-[var(--tone)] transition-colors"
          >
            {x.icon ? <NamedIcon name={x.icon} className="size-3.5" /> : <Ban className="size-3.5 opacity-50" />}
          </button>
        </Tooltip>
        <input
          value={x.name}
          maxLength={12}
          placeholder="말머리 이름"
          aria-label="말머리 이름"
          onChange={(e) => onChange({ name: e.target.value.replace(/[\u0000-\u001f\u007f]/g, '') })}
          className={cn(
            'h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] outline-none placeholder:text-text-subtle focus:bg-surface-2',
            !x.name.trim() && 'placeholder:text-danger/70',
          )}
        />
        <Tooltip label="색" side="top">
          <button
            ref={colorRef}
            type="button"
            aria-label="말머리 색"
            onClick={() => setColorOpen((v) => !v)}
            className="grid size-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface-2"
          >
            <span
              data-tone={x.color}
              className="size-4 rounded-full border border-[color-mix(in_srgb,var(--tone)_50%,transparent)] bg-[color-mix(in_srgb,var(--tone)_35%,transparent)]"
            />
          </button>
        </Tooltip>
        <Tooltip label="빼기" side="top">
          <button
            type="button"
            aria-label="말머리 빼기"
            onClick={onRemove}
            className="grid size-7 shrink-0 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
          >
            <Trash2 className="size-3.5" />
          </button>
        </Tooltip>
      </div>

      <Popover open={iconOpen} anchor={iconRef} onClose={() => setIconOpen(false)} label="말머리 아이콘" width={332} className="p-2">
        <div className="mb-1.5 flex justify-end">
          <button
            type="button"
            onClick={() => {
              onChange({ icon: '' });
              setIconOpen(false);
            }}
            className={cn(
              'h-6 rounded-md px-1.5 text-[11px] transition-colors hover:bg-surface-2',
              x.icon ? 'text-text-subtle hover:text-text' : 'text-accent',
            )}
          >
            아이콘 없이
          </button>
        </div>
        <IconFinder
          value={x.icon}
          onPick={(icon) => {
            onChange({ icon });
            setIconOpen(false);
          }}
        />
      </Popover>
      <Popover open={colorOpen} anchor={colorRef} onClose={() => setColorOpen(false)} label="말머리 색" width={188} className="p-2">
        <div className="grid grid-cols-5 gap-1.5">
          {COLORS.map((c) => (
            <Tooltip key={c.value} label={c.label} side="top">
              <button
                type="button"
                aria-label={`색: ${c.label}`}
                aria-pressed={x.color === c.value}
                data-tone={c.value}
                onClick={() => {
                  onChange({ color: c.value });
                  setColorOpen(false);
                }}
                className={cn(
                  'size-7 rounded-full border border-[color-mix(in_srgb,var(--tone)_50%,transparent)] bg-[color-mix(in_srgb,var(--tone)_35%,transparent)] transition-transform hover:scale-105',
                  x.color === c.value && 'ring-2 ring-text ring-offset-2 ring-offset-surface',
                )}
              />
            </Tooltip>
          ))}
        </div>
      </Popover>
    </Reorder.Item>
  );
}
