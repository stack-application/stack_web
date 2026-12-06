import { NodeSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { spring } from '@/lib/motion';

type Side = 'left' | 'right';
type Target = { pos: number; img: HTMLImageElement; align: string | null };

/** 고른 사진 (사진 블록 하나를 통째로 골랐을 때) */
function selectedImage(editor: Editor): Target | null {
  const sel = editor.state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image' || !editor.isEditable) return null;
  const img = editor.view.nodeDOM(sel.from);
  if (!(img instanceof HTMLImageElement)) return null;
  return { pos: sel.from, img, align: (sel.node.attrs.textAlign as string | null) ?? null };
}

/** 사진이 놓인 칸의 글 폭 (안쪽 여백 빼고) — 사진 폭 % 의 기준 */
function contentWidth(img: HTMLImageElement) {
  const box = img.parentElement;
  if (!box) return img.getBoundingClientRect().width;
  const cs = getComputedStyle(box);
  return box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
}

/**
 * 사진 크기 끌어서 바꾸기 (글 · 홈 · 환영 메시지 쓰기): 사진을 고르면 양옆에 손잡이.
 * 끄는 동안은 사진 폭만 DOM 에 바로 (매 프레임 React 상태 안 바꿈), 놓으면 size(%) 로 저장.
 * 가운데 정렬이면 양쪽으로 함께 커짐. 손잡이를 두 번 누르면 원래 크기로.
 */
export function ImageResize({ editor }: { editor: Editor }) {
  const [target, setTarget] = useState<Target | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLButtonElement>(null);
  const right = useRef<HTMLButtonElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);

  // 고른 사진이 바뀌면
  useEffect(() => {
    const sync = () => !dragging.current && setTarget(selectedImage(editor));
    sync();
    editor.on('selectionUpdate', sync);
    editor.on('update', sync);
    return () => {
      editor.off('selectionUpdate', sync);
      editor.off('update', sync);
    };
  }, [editor]);

  // 손잡이 자리: 사진 양옆 가운데 (사진 크기가 바뀌거나 불러와지면 다시)
  const place = () => {
    const t = target;
    const box = layer.current?.getBoundingClientRect();
    if (!t || !box) return;
    const r = t.img.getBoundingClientRect();
    const y = r.top - box.top + r.height / 2;
    if (left.current) left.current.style.transform = `translate(${r.left - box.left}px, ${y}px)`;
    if (right.current) right.current.style.transform = `translate(${r.right - box.left}px, ${y}px)`;
    if (label.current) label.current.style.transform = `translate(${r.left - box.left + r.width / 2}px, ${r.top - box.top + 8}px)`;
  };
  useEffect(() => {
    if (!target) return;
    place();
    const ro = new ResizeObserver(place);
    ro.observe(target.img);
    if (layer.current) ro.observe(layer.current);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const start = (side: Side) => (e: React.PointerEvent<HTMLButtonElement>) => {
    const t = target;
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    dragging.current = true;
    const full = contentWidth(t.img);
    const startW = t.img.getBoundingClientRect().width;
    const startX = e.clientX;
    // 가운데 정렬은 양쪽으로 커지므로 두 배
    const factor = t.align === 'center' ? 2 : 1;
    let pct = Math.round((startW / full) * 100);
    if (label.current) label.current.style.opacity = '1';

    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) * (side === 'right' ? 1 : -1) * factor;
      pct = Math.max(10, Math.min(100, Math.round(((startW + dx) / full) * 100)));
      t.img.style.width = `${pct}%`;
      if (label.current) label.current.textContent = pct >= 100 ? '원래 크기' : `${pct}%`;
      place();
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      dragging.current = false;
      if (label.current) label.current.style.opacity = '0';
      editor
        .chain()
        .setNodeSelection(t.pos)
        .updateAttributes('image', { size: pct >= 100 ? null : pct })
        .run();
      setTarget(selectedImage(editor));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  const reset = () => {
    if (!target) return;
    editor.chain().setNodeSelection(target.pos).updateAttributes('image', { size: null }).run();
  };

  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 z-10" aria-hidden={!target}>
      <AnimatePresence>
        {target && (
          <motion.div key={target.pos} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={spring.snappy}>
            {(['left', 'right'] as const).map((side) => (
              <button
                key={side}
                ref={side === 'left' ? left : right}
                type="button"
                aria-label={side === 'left' ? '왼쪽으로 끌어 사진 크기 바꾸기' : '오른쪽으로 끌어 사진 크기 바꾸기'}
                title="끌어서 크기 바꾸기 · 두 번 누르면 원래 크기"
                onPointerDown={start(side)}
                onDoubleClick={reset}
                // 손가락으로 끌어도 화면이 같이 움직이지 않게. 누르는 곳은 넉넉하게, 보이는 막대는 가늘게
                className="pointer-events-auto absolute top-0 left-0 -mt-6 -ml-3 grid h-12 w-6 cursor-ew-resize touch-none place-items-center"
              >
                <span className="h-9 w-1.5 rounded-full bg-accent shadow-[0_0_0_2px_var(--c-bg)]" />
              </button>
            ))}
            <span
              ref={label}
              className="absolute top-0 left-0 rounded-md bg-bg/85 px-1.5 py-0.5 text-[11px] font-medium text-text opacity-0 shadow-sm backdrop-blur-md transition-opacity"
              style={{ translate: '-50% 0' }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
