import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Ban } from 'lucide-react';
import { useRef, useState } from 'react';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { IconFinder } from '@/features/icons/IconPicker';
import { isEmojiIcon, NamedIcon } from '@/features/icons/NamedIcon';
import { cn } from '@/lib/cn';
import { COLOR_NAME, PALETTE } from '../colors';

/** 콜아웃 색: 강조 색 + 글자 색 목록과 같은 색들 */
export type CalloutTone = 'accent' | (typeof PALETTE)[number];
export const CALLOUT_TONES: { value: CalloutTone; label: string }[] = [
  { value: 'accent', label: '기본' },
  ...PALETTE.map((c) => ({ value: c as CalloutTone, label: COLOR_NAME[c] })),
];
const TONES = new Set<string>(CALLOUT_TONES.map((t) => t.value));
/** 예전 이름 → 지금 이름 */
const LEGACY: Record<string, CalloutTone> = { info: 'accent', note: 'gray', success: 'green', warning: 'yellow', danger: 'red' };
export const calloutTone = (v: unknown): CalloutTone => (typeof v === 'string' ? (TONES.has(v) ? (v as CalloutTone) : (LEGACY[v] ?? 'accent')) : 'accent');
/** 아이콘: 아이콘 이름 · 이모지 · '' (없음) */
export const calloutIcon = (v: unknown) => (typeof v === 'string' && (v === '' || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) || isEmojiIcon(v)) ? v : 'info');

/** 콜아웃: 아이콘 + 색 상자 (안에 글을 자유롭게). 아이콘을 누르면 색 · 아이콘(이모지도) 고르기 */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      tone: { default: 'accent', parseHTML: (el) => el.getAttribute('data-tone') ?? 'accent', renderHTML: (a) => ({ 'data-tone': a.tone }) },
      icon: { default: 'info', parseHTML: (el) => el.getAttribute('data-icon') ?? 'info', renderHTML: (a) => ({ 'data-icon': a.icon }) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '' }), 0],
  addNodeView: () => ReactNodeViewRenderer(CalloutView),
});

function CalloutView({ node, editor, updateAttributes }: NodeViewProps) {
  const editing = editor.isEditable;
  const tone = calloutTone(node.attrs.tone);
  const icon = calloutIcon(node.attrs.icon);
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const glyph = icon ? <NamedIcon name={icon} fallback="info" className="size-[18px]" /> : null;
  return (
    <NodeViewWrapper data-callout="" data-tone={tone} className={cn(!icon && 'no-icon')}>
      {(icon || editing) && (
        <span contentEditable={false} className="callout-icon">
          {editing ? (
            <Tooltip label="색 · 아이콘 바꾸기" side="top">
              <button
                ref={anchor}
                type="button"
                aria-label="콜아웃 색 · 아이콘 바꾸기"
                onClick={() => setOpen((v) => !v)}
                className={cn(
                  'grid size-7 place-items-center rounded-md transition-colors hover:bg-[color-mix(in_srgb,var(--tone)_18%,transparent)]',
                  !icon && 'opacity-40',
                )}
              >
                {glyph ?? <Ban className="size-4" />}
              </button>
            </Tooltip>
          ) : (
            <span className="grid size-7 place-items-center">{glyph}</span>
          )}
        </span>
      )}
      <NodeViewContent className="callout-body" />
      {editing && (
        <Popover open={open} anchor={anchor} onClose={() => setOpen(false)} label="콜아웃 꾸미기" width={332} className="p-2">
          <p className="mb-1.5 px-0.5 text-[12px] font-medium text-text-muted">색</p>
          <div className="mb-3 flex flex-wrap gap-1 px-0.5">
            {CALLOUT_TONES.map((t) => (
              <Tooltip key={t.value} label={t.label} side="top">
                <button
                  type="button"
                  aria-label={`색: ${t.label}`}
                  aria-pressed={tone === t.value}
                  data-tone={t.value}
                  onClick={() => updateAttributes({ tone: t.value })}
                  className={cn(
                    'callout-swatch size-7 rounded-full transition-transform hover:scale-105',
                    tone === t.value && 'ring-2 ring-text ring-offset-2 ring-offset-surface',
                  )}
                />
              </Tooltip>
            ))}
          </div>
          <div className="mb-1.5 flex items-center justify-between px-0.5">
            <p className="text-[12px] font-medium text-text-muted">아이콘</p>
            <button
              type="button"
              onClick={() => {
                updateAttributes({ icon: '' });
                setOpen(false);
              }}
              className={cn(
                'h-6 rounded-md px-1.5 text-[11px] transition-colors hover:bg-surface-2',
                icon ? 'text-text-subtle hover:text-text' : 'text-accent',
              )}
            >
              아이콘 없이
            </button>
          </div>
          <IconFinder
            value={icon}
            onPick={(v) => {
              updateAttributes({ icon: v });
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </NodeViewWrapper>
  );
}
