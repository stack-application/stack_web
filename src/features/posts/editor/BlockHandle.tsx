import DragHandle from '@tiptap/extension-drag-handle-react';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { NodeSelection } from '@tiptap/pm/state';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { spring } from '@/lib/motion';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu';
import { Tooltip } from '@/components/ui/Tooltip';
import { CALLOUT_TONES, type CalloutTone } from './blocks/Callout';
import { isAlign, type Align } from './colors';
import { SLASH_ITEMS } from './slash';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const DUR = 220;
/** 바꿀 수 있는 블록 (글자 블록끼리) */
const TURN_INTO = SLASH_ITEMS.filter((i) => ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'quote', 'code', 'callout', 'toggle'].includes(i.id));

/** 맨 위 블록 목록 (위치 · DOM · 처음 자리) */
function topBlocks(editor: Editor) {
  const { view } = editor;
  const list: { pos: number; node: PMNode; dom: HTMLElement; rect: DOMRect }[] = [];
  view.state.doc.forEach((node, pos) => {
    const dom = view.nodeDOM(pos);
    if (dom instanceof HTMLElement) list.push({ pos, node, dom, rect: dom.getBoundingClientRect() });
  });
  return list;
}

/**
 * 블록 첫 줄의 가운데 (블록 위에서부터의 거리). 글자가 없는 블록(빈 줄 · 사진 · 표 · 상자)은 null → 맨 위에 그대로.
 * 첫 줄 = 맨 처음 글자 조각과 같은 높이에 걸친 조각들 (이름표처럼 줄을 높이는 것까지)
 */
function firstLineCenter(dom: HTMLElement): number | null {
  const range = document.createRange();
  range.selectNodeContents(dom);
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  const first = rects[0];
  // 글자가 없는 줄(빈 줄 · 빈 제목): 블록이 한 줄 높이면 그 가운데 (글자를 치기 전에도 같은 자리)
  if (!first) {
    const h = dom.getBoundingClientRect().height;
    return h > 0 && h <= 72 ? h / 2 : null;
  }
  const line = rects.filter((r) => r.top < first.bottom - 1);
  const top = Math.min(...line.map((r) => r.top));
  const bottom = Math.max(...line.map((r) => r.bottom));
  // 한 줄이라기엔 너무 큼 (사진 · 표 · 상자) → 맨 위
  if (bottom - top > 72) return null;
  return (top + bottom) / 2 - dom.getBoundingClientRect().top;
}

const lock = (editor: Editor, v: boolean) => editor.view.dispatch(editor.state.tr.setMeta('lockDragHandle', v).setMeta('addToHistory', false));

/**
 * 블록 왼쪽 손잡이.
 * - 끌기: 블록이 손가락 · 마우스를 그대로 따라오고, 다른 블록들이 비켜 주며 자리가 바로바로 바뀜
 * - 누르기: 블록 메뉴 (바꾸기 · 복제 · 위아래로 · 삭제)
 * - + : 아래에 새 블록 (블록 메뉴 열림)
 * 끄는 동안의 움직임은 Web Animations 로만 (글 내용 DOM 의 속성을 건드리지 않아 에디터가 다시 그리지 않음)
 */
export function BlockHandle({ editor }: { editor: Editor }) {
  // 손가락이 기본인 기기(휴대폰 · 태블릿): 마우스 올림이 없으므로 쓰고 있는 블록 옆에 손잡이
  const coarse = useMediaQuery('(pointer: coarse)');
  const hovered = useRef<{ pos: number; node: PMNode } | null>(null);
  // 손잡이를 블록 맨 위가 아니라 첫 줄 가운데에 (제목 · 이름표처럼 줄이 높아도 글자와 나란히)
  const position = useMemo(
    () => ({
      placement: 'left-start' as const,
      strategy: 'absolute' as const,
      middleware: [
        {
          name: 'firstLine',
          fn: ({ x, y, rects }: { x: number; y: number; rects: { floating: { height: number } } }) => {
            const h = hovered.current;
            const dom = h ? editor.view.nodeDOM(h.pos) : null;
            const center = dom instanceof HTMLElement ? firstLineCenter(dom) : null;
            if (center === null) return { x, y };
            return { x, y: y + center - rects.floating.height / 2 };
          },
        },
      ],
    }),
    [editor],
  );
  const grip = useRef<HTMLSpanElement>(null);
  const [menu, setMenu] = useState<{ pos: number; node: PMNode } | null>(null);
  const highlight = useRef<Animation | null>(null);

  // ── 메뉴 ──
  const openMenu = (pos: number, node: PMNode) => {
    lock(editor, true);
    setMenu({ pos, node });
    // 어떤 블록인지 옅게 표시
    const dom = editor.view.nodeDOM(pos);
    if (dom instanceof HTMLElement) {
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--c-surface-2').trim();
      highlight.current = dom.animate([{ backgroundColor: 'transparent' }, { backgroundColor: bg, borderRadius: '6px' }], { duration: 150, fill: 'forwards' });
    }
  };
  const closeMenu = () => {
    setMenu(null);
    highlight.current?.cancel();
    highlight.current = null;
    lock(editor, false);
  };
  const act = (fn: (pos: number, node: PMNode) => void) => () => {
    const m = menu;
    closeMenu();
    if (m) fn(m.pos, m.node);
  };
  const remove = act((pos, node) =>
    editor
      .chain()
      .focus()
      .deleteRange({ from: pos, to: pos + node.nodeSize })
      .run(),
  );
  const duplicate = act((pos, node) => {
    const at = pos + node.nodeSize;
    editor.view.dispatch(editor.state.tr.insert(at, node.copy(node.content)));
    editor
      .chain()
      .focus()
      .setTextSelection(Math.min(at + 1, editor.state.doc.content.size))
      .run();
  });
  const moveBy = (d: -1 | 1) =>
    act((pos) => {
      const blocks = topBlocks(editor);
      const s = blocks.findIndex((b) => b.pos === pos);
      const t = s + d;
      if (s < 0 || t < 0 || t >= blocks.length) return;
      commitMove(editor, blocks, s, t);
    });
  const setTone = (tone: CalloutTone) => act((pos) => editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'tone', tone)));
  // 정렬: 글 · 제목 · 사진은 textAlign, 버튼은 자기 align
  const alignKey = (n: PMNode) => (n.type.name === 'linkButton' ? 'align' : ['paragraph', 'heading', 'image'].includes(n.type.name) ? 'textAlign' : null);
  const setAlign = (a: Align) =>
    act((pos, node) => {
      const key = alignKey(node);
      if (key) editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, key, a === 'left' && key === 'textAlign' ? null : a));
    });
  const turnInto = (id: string) =>
    act((pos) => {
      const item = TURN_INTO.find((i) => i.id === id);
      if (!item) return;
      editor
        .chain()
        .focus()
        .setTextSelection(pos + 1)
        .run();
      item.run(editor, { from: pos + 1, to: pos + 1 });
    });

  // ── 끌기 ──
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const h = hovered.current;
    if (!h) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let session: ReturnType<typeof beginDrag> | null = null;
    let started = false;
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        started = true;
        session = beginDrag(editor, h.pos, sy, grip.current);
      }
      session?.move(ev.clientY);
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!started) return openMenu(h.pos, h.node);
      session?.drop(ev.type === 'pointercancel');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  // + : 이 블록 아래에 빈 줄 → 블록 메뉴
  const addBelow = () => {
    const h = hovered.current;
    if (!h) return;
    const at = h.pos + h.node.nodeSize;
    editor
      .chain()
      .insertContentAt(at, { type: 'paragraph' })
      .focus(at + 1)
      .insertContent('/')
      .run();
  };

  const blocks = menu ? topBlocks(editor) : [];
  const index = menu ? blocks.findIndex((b) => b.pos === menu.pos) : -1;

  return (
    <>
      {coarse ? (
        <TouchGrip editor={editor} gripRef={grip} current={hovered} keep={!!menu} onPointerDown={onPointerDown} />
      ) : (
        <DragHandle editor={editor} computePositionConfig={position} onNodeChange={({ node, pos }) => (hovered.current = node && pos >= 0 ? { pos, node } : null)}>
          <div className="flex items-center gap-0.5 pr-1.5" onDragStart={(e) => e.preventDefault()}>
            <Tooltip label="아래에 블록 넣기" side="top">
              <button
                type="button"
                aria-label="아래에 블록 넣기"
                onMouseDown={(e) => e.preventDefault()}
                onClick={addBelow}
                className="grid size-6 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
              >
                <Plus className="size-4" />
              </button>
            </Tooltip>
            <Tooltip label="끌어서 옮기기 · 눌러서 메뉴" side="top">
              <span
                ref={grip}
                role="button"
                tabIndex={-1}
                aria-label="블록 메뉴"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={onPointerDown}
                className="grid h-6 w-5 cursor-grab touch-none place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text active:cursor-grabbing"
              >
                <GripVertical className="size-4" />
              </span>
            </Tooltip>
          </div>
        </DragHandle>
      )}

      <Menu open={!!menu} onClose={closeMenu} anchor={grip} label="블록 메뉴" placement="bottom-start" width={220}>
        {menu?.node.isTextblock && (
          <>
            <MenuLabel>바꾸기</MenuLabel>
            <div className="grid grid-cols-3 gap-1 px-1 pb-1">
              {TURN_INTO.map((it) => {
                const on = isKind(menu.node, it.id);
                return (
                  <button
                    key={it.id}
                    type="button"
                    role="menuitem"
                    aria-label={`바꾸기: ${it.label}`}
                    aria-pressed={on}
                    onClick={turnInto(it.id)}
                    className={
                      'flex h-14 w-full flex-col items-center justify-center gap-1 rounded-lg transition-colors outline-none focus-visible:bg-surface-2 ' +
                      (on ? 'bg-surface-2 text-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text')
                    }
                  >
                    <it.icon className="size-4" />
                    <span className="max-w-full truncate px-1 text-[11px] leading-none">{it.label}</span>
                  </button>
                );
              })}
            </div>
            <MenuSeparator />
          </>
        )}
        {menu?.node.type.name === 'callout' && (
          <>
            <MenuLabel>색</MenuLabel>
            <div className="flex flex-wrap gap-1.5 px-2.5 pb-2">
              {CALLOUT_TONES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="menuitem"
                  aria-label={`색: ${t.label}`}
                  aria-pressed={menu.node.attrs.tone === t.value}
                  onClick={setTone(t.value)}
                  data-tone={t.value}
                  className={
                    'callout-swatch size-7 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent ' +
                    (menu.node.attrs.tone === t.value ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : '')
                  }
                />
              ))}
            </div>
            <MenuSeparator />
          </>
        )}
        {menu && alignKey(menu.node) && (
          <>
            <MenuLabel>정렬</MenuLabel>
            <div className="grid grid-cols-3 gap-1 px-1 pb-1">
              {(
                [
                  ['left', '왼쪽', AlignLeft],
                  ['center', '가운데', AlignCenter],
                  ['right', '오른쪽', AlignRight],
                ] as const
              ).map(([a, label, Icon]) => {
                const cur = menu.node.attrs[alignKey(menu.node)!];
                const on = (isAlign(cur) ? cur : 'left') === a;
                return (
                  <button
                    key={a}
                    type="button"
                    role="menuitem"
                    aria-label={`정렬: ${label}`}
                    aria-pressed={on}
                    onClick={setAlign(a)}
                    className={
                      'flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-[12px] transition-colors outline-none focus-visible:bg-surface-2 ' +
                      (on ? 'bg-surface-2 text-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text')
                    }
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                );
              })}
            </div>
            <MenuSeparator />
          </>
        )}
        <MenuItem icon={<Copy className="size-4" />} onSelect={duplicate}>
          복제
        </MenuItem>
        <MenuItem icon={<ArrowUp className="size-4" />} disabled={index <= 0} onSelect={moveBy(-1)}>
          위로 옮기기
        </MenuItem>
        <MenuItem icon={<ArrowDown className="size-4" />} disabled={index < 0 || index >= blocks.length - 1} onSelect={moveBy(1)}>
          아래로 옮기기
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 className="size-4" />} danger onSelect={remove}>
          삭제
        </MenuItem>
      </Menu>
    </>
  );
}

/** 지금 블록이 이 종류인지 (바꾸기 메뉴에 표시) */
function isKind(node: PMNode, id: string) {
  if (id === 'p') return node.type.name === 'paragraph';
  if (id === 'code') return node.type.name === 'codeBlock';
  if (id.startsWith('h')) return node.type.name === 'heading' && node.attrs.level === Number(id.slice(1));
  return false;
}

/** 블록을 s 번째에서 t 번째로 (문서에서 실제로 옮기고, 새 자리에서 원래 자리부터 미끄러져 옴) */
function commitMove(editor: Editor, blocks: ReturnType<typeof topBlocks>, s: number, t: number, from?: DOMRect) {
  const src = blocks[s]!;
  const start = from ?? src.dom.getBoundingClientRect();
  const tr = editor.state.tr.delete(src.pos, src.pos + src.node.nodeSize);
  let at = 0;
  tr.doc.forEach((n, _off, i) => {
    if (i < t) at += n.nodeSize;
  });
  tr.insert(at, src.node);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size))));
  editor.view.dispatch(tr);
  const dom = editor.view.nodeDOM(at);
  if (dom instanceof HTMLElement) {
    const r = dom.getBoundingClientRect();
    dom.animate([{ transform: `translate(${start.left - r.left}px, ${start.top - r.top}px)` }, { transform: 'none' }], { duration: DUR, easing: EASE });
  }
}

/** 끌기 시작: 따라다니는 복사본 · 비켜 주는 블록 · 가장자리 자동 스크롤 */
function beginDrag(editor: Editor, pos: number, startY: number, grip: HTMLElement | null) {
  const blocks = topBlocks(editor);
  const s = blocks.findIndex((b) => b.pos === pos);
  if (s < 0) return null;
  const src = blocks[s]!;
  lock(editor, true);
  const handle = grip?.closest<HTMLElement>('.drag-handle');
  if (handle) handle.style.opacity = '0';

  // 블록 하나가 차지하는 높이 (블록 사이 간격 포함)
  const next = blocks[s + 1];
  const prev = blocks[s - 1];
  const slot = next ? next.rect.top - src.rect.top : prev ? src.rect.bottom - prev.rect.bottom : src.rect.height;

  // 따라다니는 복사본 (같은 글 모양으로)
  const ghost = document.createElement('div');
  ghost.className = 'post-content';
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${src.rect.left}px`,
    top: `${src.rect.top}px`,
    width: `${src.rect.width}px`,
    pointerEvents: 'none',
    zIndex: '130',
    margin: '0',
    borderRadius: '8px',
    background: 'var(--c-bg)',
    boxShadow: '0 10px 30px rgb(0 0 0 / 0.28)',
    outline: '1px solid var(--c-border)',
    outlineOffset: '4px',
  } satisfies Partial<CSSStyleDeclaration>);
  const copy = src.dom.cloneNode(true) as HTMLElement;
  copy.style.margin = '0';
  ghost.appendChild(copy);
  document.body.appendChild(ghost);
  ghost.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.015)' }], { duration: 160, easing: EASE, fill: 'forwards' });
  const fade = src.dom.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });

  // 본문 스크롤 (끄는 동안 위 · 아래 끝에 가면 저절로)
  const scroller = (editor.view.dom.closest('#main') as HTMLElement | null) ?? document.scrollingElement!;
  const scroll0 = scroller.scrollTop;
  let pointerY = startY;
  const grabY = startY - src.rect.top;

  const offsets = blocks.map(() => 0);
  const anims: (Animation | null)[] = blocks.map(() => null);
  let target = s;
  const shift = (t: number) => {
    blocks.forEach((b, i) => {
      if (i === s) return;
      const off = t > s && i > s && i <= t ? -slot : t < s && i >= t && i < s ? slot : 0;
      if (offsets[i] === off) return;
      offsets[i] = off;
      const cur = getComputedStyle(b.dom).transform;
      anims[i]?.cancel();
      anims[i] = b.dom.animate([{ transform: cur === 'none' ? 'translateY(0px)' : cur }, { transform: `translateY(${off}px)` }], {
        duration: DUR,
        easing: EASE,
        fill: 'forwards',
      });
    });
  };
  const update = () => {
    const dy = scroller.scrollTop - scroll0;
    ghost.style.top = `${pointerY - grabY}px`;
    // 문서 기준 복사본 가운데
    const center = pointerY - grabY + src.rect.height / 2 + dy;
    let t = 0;
    blocks.forEach((b, i) => {
      if (i !== s && b.rect.top + b.rect.height / 2 < center) t++;
    });
    if (t !== target) {
      target = t;
      shift(t);
    }
  };

  let raf = 0;
  const edge = () => {
    const r = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const zone = 64;
    const v = pointerY < r.top + zone ? -(r.top + zone - pointerY) / 4 : pointerY > r.bottom - zone ? (pointerY - (r.bottom - zone)) / 4 : 0;
    if (v) {
      scroller.scrollTop += Math.max(-18, Math.min(18, v));
      update();
    }
    raf = requestAnimationFrame(edge);
  };
  raf = requestAnimationFrame(edge);

  return {
    move(y: number) {
      pointerY = y;
      update();
    },
    drop(cancel: boolean) {
      cancelAnimationFrame(raf);
      const from = ghost.getBoundingClientRect();
      anims.forEach((a) => a?.cancel());
      fade.cancel();
      ghost.remove();
      if (handle) handle.style.opacity = '';
      lock(editor, false);
      if (!cancel && target !== s) commitMove(editor, blocks, s, target, from);
      else
        src.dom.animate(
          [
            { transform: `translate(${from.left - src.dom.getBoundingClientRect().left}px, ${from.top - src.dom.getBoundingClientRect().top}px)` },
            { transform: 'none' },
          ],
          { duration: DUR, easing: EASE },
        );
    },
  };
}

/**
 * 손가락용 손잡이: 커서가 있는 맨 위 블록의 왼쪽(화면 여백)에 붙음.
 * 누르면 블록 메뉴, 끌면 블록이 따라오며 옮겨짐 (마우스 손잡이와 같은 동작).
 * 에디터를 떠나면 숨김 (메뉴가 열려 있거나 끄는 중이면 유지)
 */
function TouchGrip({
  editor,
  gripRef,
  current,
  keep,
  onPointerDown,
}: {
  editor: Editor;
  gripRef: React.RefObject<HTMLSpanElement | null>;
  current: React.RefObject<{ pos: number; node: PMNode } | null>;
  keep: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  const [at, setAt] = useState<{ pos: number; node: PMNode; top: number; left: number; h: number } | null>(null);
  const [focused, setFocused] = useState(false);
  const pressing = useRef(false);

  const measure = useCallback(() => {
    const { view, state } = editor;
    const sel = state.selection;
    const pos = sel instanceof NodeSelection && sel.$from.depth === 0 ? sel.from : sel.$from.depth >= 1 ? sel.$from.before(1) : null;
    const node = pos == null ? null : state.doc.nodeAt(pos);
    const dom = pos == null ? null : view.nodeDOM(pos);
    const box = view.dom.parentElement?.parentElement;
    if (pos == null || !node || !(dom instanceof HTMLElement) || !box) return setAt(null);
    const r = dom.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const v = view.dom.getBoundingClientRect();
    // 글자 블록은 첫 줄 가운데에, 나머지는 위쪽에
    const line = node.isTextblock ? Math.min(r.height, parseFloat(getComputedStyle(dom).lineHeight) || 24) : 28;
    setAt({ pos, node, top: r.top - b.top + line / 2 - 14, left: v.left - b.left, h: line });
  }, [editor]);

  useEffect(() => {
    let raf = 0;
    const soon = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    let blurTimer: number | undefined;
    const onFocus = () => {
      window.clearTimeout(blurTimer);
      setFocused(true);
      soon();
    };
    // 손잡이를 누르는 순간 에디터가 잠깐 포커스를 잃어도 사라지지 않게 조금 기다림
    const onBlur = () => {
      blurTimer = window.setTimeout(() => !pressing.current && setFocused(false), 200);
    };
    editor.on('selectionUpdate', soon);
    editor.on('update', soon);
    editor.on('focus', onFocus);
    editor.on('blur', onBlur);
    window.addEventListener('resize', soon);
    if (editor.isFocused) onFocus();
    return () => {
      editor.off('selectionUpdate', soon);
      editor.off('update', soon);
      editor.off('focus', onFocus);
      editor.off('blur', onBlur);
      window.removeEventListener('resize', soon);
      cancelAnimationFrame(raf);
      window.clearTimeout(blurTimer);
    };
  }, [editor, measure]);

  const show = !!at && (focused || keep);
  return (
    <AnimatePresence>
      {show && (
        <motion.span
          ref={gripRef}
          role="button"
          tabIndex={-1}
          aria-label="블록 메뉴 · 끌어서 옮기기"
          initial={{ opacity: 0, scale: 0.7, x: at.left, y: at.top }}
          animate={{ opacity: 1, scale: 1, x: at.left, y: at.top }}
          exit={{ opacity: 0, scale: 0.7 }}
          transition={spring.snappy}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            pressing.current = true;
            current.current = { pos: at.pos, node: at.node };
            const up = () => {
              pressing.current = false;
              window.removeEventListener('pointerup', up);
              window.removeEventListener('pointercancel', up);
            };
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', up);
            onPointerDown(e);
          }}
          className="absolute top-0 left-0 z-10 grid h-7 w-5 touch-none place-items-center rounded-md text-text-subtle active:bg-surface-2 active:text-text"
        >
          <GripVertical className="size-4" />
        </motion.span>
      )}
    </AnimatePresence>
  );
}
