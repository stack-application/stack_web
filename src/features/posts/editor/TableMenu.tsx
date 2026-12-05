import type { Editor } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Ban,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Ellipsis,
  PaintBucket,
  PanelLeft,
  PanelTop,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
} from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Layer } from '@/components/ui/Layer';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { bgColor, COLOR_NAME, PALETTE } from './colors';

/** 지금 커서가 든 표의 바깥 상자 (열 폭 조절 때문에 감싸는 div 가 있음) */
function currentTable(editor: Editor): HTMLElement | null {
  if (!editor.isEditable || !editor.isActive('table')) return null;
  const { node } = editor.view.domAtPos(editor.state.selection.from);
  const el = node instanceof HTMLElement ? node : node.parentElement;
  return (el?.closest('.tableWrapper') as HTMLElement | null) ?? (el?.closest('table') as HTMLElement | null);
}

/**
 * 표 도구: 커서가 표 안에 있으면 표 바로 위에 뜸.
 * 행 · 열 넣기, 칸 합치기 · 나누기 (여러 칸을 끌어 고른 뒤), 머리글 행 · 열, 칸 색, 행 · 열 · 표 지우기
 */
export function TableMenu({ editor }: { editor: Editor }) {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [table, setTable] = useState<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const paint = useRef<HTMLButtonElement>(null);
  const alignBtn = useRef<HTMLButtonElement>(null);
  const [alignOpen, setAlignOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paintOpen, setPaintOpen] = useState(false);

  // 커서 · 내용이 바뀌면 어느 표인지 다시
  useEffect(() => {
    const update = () => {
      setTable(currentTable(editor));
      bump();
    };
    editor.on('update', update);
    editor.on('selectionUpdate', update);
    editor.on('focus', update);
    return () => {
      editor.off('update', update);
      editor.off('selectionUpdate', update);
      editor.off('focus', update);
    };
  }, [editor]);

  // 표 위에 자리 잡기 (스크롤 · 창 크기 · 표 크기 변화에도)
  useEffect(() => {
    if (!table) return setPos(null);
    const place = () => {
      const r = table.getBoundingClientRect();
      setPos({ left: Math.max(8, r.left), top: Math.max(8, r.top - 46) });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(table);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [table]);

  const run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => () => fn(editor.chain().focus()).run();
  const can = editor.can();
  const show = !!table && !!pos;

  return (
    <Layer>
      <AnimatePresence>
        {show && (
          <motion.div
            role="toolbar"
            aria-label="표 도구"
            className="fixed z-[105] flex items-center gap-0.5 rounded-xl border border-border-strong bg-surface p-1 shadow-[0_12px_32px_rgb(0_0_0/0.28)]"
            style={{ left: pos.left, top: pos.top }}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.12 } }}
            transition={spring.snappy}
            // 누를 때 에디터 커서를 잃지 않게
            onMouseDown={(e) => e.preventDefault()}
          >
            <Tool label="위에 행 넣기" onClick={run((c) => c.addRowBefore())}>
              <BetweenHorizontalStart className="size-4" />
            </Tool>
            <Tool label="아래에 행 넣기" onClick={run((c) => c.addRowAfter())}>
              <BetweenHorizontalEnd className="size-4" />
            </Tool>
            <Tool label="왼쪽에 열 넣기" onClick={run((c) => c.addColumnBefore())}>
              <BetweenVerticalStart className="size-4" />
            </Tool>
            <Tool label="오른쪽에 열 넣기" onClick={run((c) => c.addColumnAfter())}>
              <BetweenVerticalEnd className="size-4" />
            </Tool>
            <Divider />
            <Tool label="칸 합치기 (여러 칸을 끌어 고른 뒤)" disabled={!can.mergeCells()} onClick={run((c) => c.mergeCells())}>
              <TableCellsMerge className="size-4" />
            </Tool>
            <Tool label="칸 나누기" disabled={!can.splitCell()} onClick={run((c) => c.splitCell())}>
              <TableCellsSplit className="size-4" />
            </Tool>
            <Divider />
            <Tool label="첫 행을 머리글로" on={isHeaderRow(editor)} onClick={run((c) => c.toggleHeaderRow())}>
              <PanelTop className="size-4" />
            </Tool>
            <Tool label="첫 열을 머리글로" on={isHeaderColumn(editor)} onClick={run((c) => c.toggleHeaderColumn())}>
              <PanelLeft className="size-4" />
            </Tool>
            <Tool label="칸 정렬" ref={alignBtn} on={alignOpen} onClick={() => setAlignOpen((v) => !v)}>
              <AlignCenter className="size-4" />
            </Tool>
            <Tool label="칸 색" ref={paint} on={paintOpen} onClick={() => setPaintOpen((v) => !v)}>
              <PaintBucket className="size-4" />
            </Tool>
            <Divider />
            <Tool label="더 보기" ref={more} on={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
              <Ellipsis className="size-4" />
            </Tool>
          </motion.div>
        )}
      </AnimatePresence>

      <Popover open={paintOpen && show} anchor={paint} onClose={() => setPaintOpen(false)} label="칸 색" width={196} className="p-2">
        <p className="mb-1.5 px-0.5 text-[12px] font-medium text-text-muted">칸 색</p>
        <div className="grid grid-cols-5 gap-1.5" onMouseDown={(e) => e.preventDefault()}>
          <Tooltip label="없음" side="top">
            <button
              type="button"
              aria-label="칸 색: 없음"
              onClick={() => {
                editor.chain().focus().setCellAttribute('background', null).run();
                setPaintOpen(false);
              }}
              className="grid size-8 place-items-center rounded-md border border-border text-text-subtle transition-transform hover:scale-105"
            >
              <Ban className="size-3.5" />
            </button>
          </Tooltip>
          {PALETTE.map((c) => (
            <Tooltip key={c} label={COLOR_NAME[c]} side="top">
              <button
                type="button"
                aria-label={`칸 색: ${COLOR_NAME[c]}`}
                onClick={() => {
                  editor.chain().focus().setCellAttribute('background', bgColor(c)).run();
                  setPaintOpen(false);
                }}
                className="size-8 rounded-md border border-border transition-transform hover:scale-105"
                style={{ background: bgColor(c) }}
              />
            </Tooltip>
          ))}
        </div>
      </Popover>

      <Popover open={alignOpen && show} anchor={alignBtn} onClose={() => setAlignOpen(false)} label="칸 정렬" width={212} className="p-2">
        <AlignPanel editor={editor} />
      </Popover>

      <Menu open={moreOpen && show} onClose={() => setMoreOpen(false)} anchor={more} label="표 더 보기" width={200}>
        <MenuItem icon={<Trash2 className="size-4" />} disabled={!can.deleteRow()} onSelect={() => (setMoreOpen(false), run((c) => c.deleteRow())())}>
          행 지우기
        </MenuItem>
        <MenuItem icon={<Trash2 className="size-4" />} disabled={!can.deleteColumn()} onSelect={() => (setMoreOpen(false), run((c) => c.deleteColumn())())}>
          열 지우기
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 className="size-4" />} danger onSelect={() => (setMoreOpen(false), run((c) => c.deleteTable())())}>
          표 지우기
        </MenuItem>
      </Menu>
    </Layer>
  );
}

/** 첫 행 · 첫 열이 머리글인지 (지금 표) */
function firstCells(editor: Editor) {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name === 'table') {
      const firstRow = n.firstChild;
      return { row: firstRow, col: [...Array(n.childCount).keys()].map((i) => n.child(i).firstChild) };
    }
  }
  return null;
}
const isHeaderRow = (editor: Editor) => {
  const f = firstCells(editor);
  return !!f?.row && f.row.childCount > 0 && [...Array(f.row.childCount).keys()].every((i) => f.row!.child(i).type.name === 'tableHeader');
};
const isHeaderColumn = (editor: Editor) => {
  const f = firstCells(editor);
  return !!f && f.col.length > 0 && f.col.every((c) => c?.type.name === 'tableHeader');
};

function Divider() {
  return <span className="mx-0.5 h-5 w-px bg-border" />;
}

function Tool({
  label,
  on = false,
  disabled = false,
  onClick,
  children,
  ref,
}: {
  label: string;
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <Tooltip label={label} side="top">
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-pressed={on}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'grid size-8 place-items-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-35',
          on ? 'bg-surface-2 text-accent' : 'text-text-muted enabled:hover:bg-surface-2 enabled:hover:text-text',
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** 칸 정렬: 가로 · 세로 (고른 칸 모두, 커서만 있으면 그 칸) */
function AlignPanel({ editor }: { editor: Editor }) {
  const cell = editor.isActive('tableHeader') ? 'tableHeader' : 'tableCell';
  const { align, valign } = editor.getAttributes(cell) as { align?: string | null; valign?: string | null };
  const set = (name: 'align' | 'valign', v: string | null) => editor.chain().focus().setCellAttribute(name, v).run();
  const row = (title: string, name: 'align' | 'valign', cur: string, items: readonly (readonly [string, string, typeof AlignLeft])[]) => (
    <div>
      <p className="mb-1 px-0.5 text-[12px] font-medium text-text-muted">{title}</p>
      <div className="grid grid-cols-3 gap-1" onMouseDown={(e) => e.preventDefault()}>
        {items.map(([v, label, Icon]) => {
          const on = cur === v;
          return (
            <button
              key={v}
              type="button"
              aria-label={`${title}: ${label}`}
              aria-pressed={on}
              // 기본값(왼쪽 · 위)은 저장하지 않음
              onClick={() => set(name, v === 'left' || v === 'top' ? null : v)}
              className={cn(
                'flex h-12 flex-col items-center justify-center gap-1 rounded-lg text-[11px] transition-colors',
                on ? 'bg-surface-2 text-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text',
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5">
      {row('가로', 'align', align ?? 'left', [
        ['left', '왼쪽', AlignLeft],
        ['center', '가운데', AlignCenter],
        ['right', '오른쪽', AlignRight],
      ] as const)}
      {row('세로', 'valign', valign ?? 'top', [
        ['top', '위', AlignVerticalJustifyStart],
        ['middle', '가운데', AlignVerticalJustifyCenter],
        ['bottom', '아래', AlignVerticalJustifyEnd],
      ] as const)}
    </div>
  );
}
