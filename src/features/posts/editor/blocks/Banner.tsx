import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { animate, AnimatePresence, motion, useMotionValue, useMotionValueEvent, useTransform } from 'motion/react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ImageCropDialog } from '@/components/image/ImageCropDialog';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { toast } from '@/components/ui/Toaster';
import { uploadPostBlob } from '@/features/posts/api';
import { isSafeHref } from '../safe';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { useBlockCtx } from './context';

export interface Slide {
  src: string;
  href: string;
}
type Ratio = '2' | '3' | '4';
const RATIOS: { value: Ratio; label: string }[] = [
  { value: '2', label: '2:1' },
  { value: '3', label: '3:1' },
  { value: '4', label: '4:1' },
];

/** 배너: 사진 여러 장이 차례로 넘어감 (사진마다 링크). 광고 · 이벤트 안내 자리 */
export const Banner = Node.create({
  name: 'banner',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      slides: {
        default: [] as Slide[],
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute('data-slides') ?? '[]') as Slide[];
          } catch {
            return [];
          }
        },
        renderHTML: (a) => ({ 'data-slides': JSON.stringify(a.slides ?? []) }),
      },
      ratio: { default: '3', parseHTML: (el) => el.getAttribute('data-ratio') ?? '3', renderHTML: (a) => ({ 'data-ratio': a.ratio }) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-banner]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-banner': '' })],
  addNodeView: () => ReactNodeViewRenderer(BannerView),
});

function BannerView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const slides = (node.attrs.slides ?? []) as Slide[];
  const ratio = (node.attrs.ratio ?? '3') as Ratio;
  const editing = editor.isEditable;
  const [open, setOpen] = useState(false);

  if (!editing && slides.length === 0) return <NodeViewWrapper />;
  return (
    <NodeViewWrapper className="my-3" contentEditable={false}>
      <div className={cn('group relative rounded-xl transition-shadow', selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg')}>
        {slides.length ? (
          <Carousel slides={slides} ratio={ratio} linked={!editing} />
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong text-text-subtle transition-colors hover:bg-surface hover:text-text-muted"
            style={{ aspectRatio: `${ratio} / 1` }}
          >
            <ImagePlus className="size-6" />
            <span className="text-[13px]">배너 사진 넣기</span>
          </button>
        )}
        {editing && slides.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="absolute top-2.5 right-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg bg-bg/85 px-2.5 text-[12px] font-medium text-text shadow-sm backdrop-blur-md transition-colors hover:bg-bg"
          >
            <Pencil className="size-3.5" />
            배너 편집
          </button>
        )}
      </div>
      {editing && <BannerDialog open={open} onClose={() => setOpen(false)} slides={slides} ratio={ratio} onChange={(a) => updateAttributes(a)} />}
    </NodeViewWrapper>
  );
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * 넘어가는 사진 (5초마다, 마우스를 올리면 멈춤) — 끝없이 한 방향으로.
 * 위치(pos)는 끝이 없는 정수이고 사진은 pos 를 n 으로 나눈 나머지 → 마지막 다음에 첫 사진이 바로 이어짐.
 * 띠 하나를 밀어서 넘기므로 넘기는 중에 또 눌러도 겹치지 않고 새 자리로 이어서 감.
 * 화면 근처(지금 보이는 자리 ±1)의 사진만 그림.
 */
function Carousel({ slides, ratio, linked }: { slides: Slide[]; ratio: Ratio; linked: boolean }) {
  const n = slides.length;
  const [pos, setPos] = useState(0);
  const posRef = useRef(pos);
  posRef.current = pos;
  const [paused, setPaused] = useState(false);
  const x = useMotionValue(0);
  const trackX = useTransform(x, (v) => `${-v * 100}%`);
  const [range, setRange] = useState<[number, number]>([-1, 1]);
  useMotionValueEvent(x, 'change', (v) => {
    const lo = Math.floor(v) - 1;
    const hi = Math.ceil(v) + 1;
    setRange((r) => (r[0] === lo && r[1] === hi ? r : [lo, hi]));
  });
  const anim = useRef<ReturnType<typeof animate> | null>(null);
  // 손이 닿아 있는 동안은 넘기기를 시작하지 않음 (끄는 위치와 다투지 않게, 떼면 정한 자리로)
  const held = useRef(false);
  const go = (to: number) => {
    if (held.current) return;
    anim.current?.stop();
    anim.current = animate(x, to, spring.smooth);
  };
  useEffect(() => {
    go(pos);
    return () => anim.current?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, x]);

  // ── 끌어서 넘기기 (마우스 · 손가락) ──
  // 끄는 동안 띠가 손을 따라오고, 놓으면 많이 밀었거나 빠르게 튕겼을 때 옆 사진으로 · 아니면 제자리로
  const box = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // 새로 누르면 '방금 끌었음' 은 지움 (손가락으로 끈 뒤에는 누르기가 오지 않아 남아 있다가 다음 누르기를 막던 것)
    dragged.current = false;
    if (n < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const el = box.current;
    if (!el) return;
    const width = el.getBoundingClientRect().width || 1;
    const sx = e.clientX;
    const sy = e.clientY;
    // 넘어가는 중에 잡으면 그 자리에서 멈춰 잡음 (손을 대는 순간의 위치에서 이어서 끔 → 튀지 않음)
    const wasMoving = !!anim.current && x.isAnimating();
    anim.current?.stop();
    held.current = true;
    const start = x.get();
    let moving = false;
    let lastX = sx;
    let lastT = performance.now();
    let vx = 0;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      if (!moving) {
        // 세로로 더 움직이면 페이지 스크롤에 맡김
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(ev.clientY - sy)) return;
        moving = true;
        dragged.current = true;
        setDragging(true);
        el.setPointerCapture?.(ev.pointerId);
      }
      const now = performance.now();
      vx = (ev.clientX - lastX) / Math.max(now - lastT, 1);
      lastX = ev.clientX;
      lastT = now;
      x.set(start - dx / width);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      held.current = false;
      // 끌지 않고 뗌(누르기 · 세로 스크롤): 멈췄던(또는 그 사이 바뀐) 자리로 이어서
      if (!moving) {
        if (wasMoving || Math.abs(x.get() - posRef.current) > 0.001) go(posRef.current);
        return;
      }
      setDragging(false);
      // 마우스로 끈 뒤 바로 따라오는 누르기만 막고 지움
      window.setTimeout(() => (dragged.current = false), 0);
      // 놓은 자리에서 정함: 빠르게 튕겼거나 많이 밀었으면 그 방향의 다음 사진, 아니면 가장 가까운 사진
      const p = x.get();
      const flick = Math.abs(vx) > 0.45;
      const dir = flick ? (vx < 0 ? 1 : -1) : p - start > 0.2 ? 1 : p - start < -0.2 ? -1 : 0;
      const to = dir > 0 ? Math.floor(p) + 1 : dir < 0 ? Math.ceil(p) - 1 : Math.round(p);
      if (to === posRef.current) go(to);
      setPos(to);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  useEffect(() => {
    if (n < 2 || paused) return;
    const t = window.setInterval(() => setPos((p) => p + 1), 5000);
    return () => window.clearInterval(t);
  }, [n, paused]);

  const cur = mod(pos, n);
  // 점을 누르면 가까운 쪽으로
  const goTo = (k: number) =>
    setPos((p) => {
      let d = k - mod(p, n);
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      return p + d;
    });

  const cells: number[] = [];
  if (n === 1) cells.push(0);
  else for (let k = range[0]; k <= range[1]; k++) cells.push(k);

  return (
    <div
      ref={box}
      className={cn(
        'relative touch-pan-y overflow-hidden rounded-xl bg-surface-2 select-none',
        n > 1 && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
      )}
      style={{ aspectRatio: `${ratio} / 1` }}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => !dragging && setPaused(false)}
      onPointerDown={onPointerDown}
      // 사진 · 링크를 브라우저가 끌어 가지 않게 (끌면 넘기기)
      onDragStart={(e) => e.preventDefault()}
      // 끈 뒤에는 사진 링크가 열리지 않게
      onClickCapture={(e) => {
        if (dragged.current) {
          e.preventDefault();
          e.stopPropagation();
          dragged.current = false;
        }
      }}
    >
      <motion.div className="absolute inset-0" style={{ x: n > 1 ? trackX : 0 }}>
        {cells.map((k) => {
          const s = slides[mod(k, n)]!;
          const on = k === pos;
          // 글 사진 모양(.post-content img 의 위아래 여백 · 둥근 모서리)이 붙지 않게
          const img = <img src={s.src} alt="" draggable={false} className="m-0 size-full rounded-none object-cover" />;
          return (
            <div key={k} className="absolute inset-y-0 w-full" style={{ left: `${k * 100}%` }} aria-hidden={!on}>
              {linked && s.href && isSafeHref(s.href) ? (
                <a href={s.href} target="_blank" rel="noopener noreferrer nofollow" tabIndex={on ? 0 : -1} draggable={false} className="block size-full">
                  {img}
                </a>
              ) : (
                img
              )}
            </div>
          );
        })}
      </motion.div>
      {n > 1 && (
        <>
          <button
            type="button"
            aria-label="이전 배너"
            onClick={() => setPos((p) => p - 1)}
            className="absolute top-1/2 left-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-bg/70 text-text opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-bg/90 pointer-coarse:hidden"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="다음 배너"
            onClick={() => setPos((p) => p + 1)}
            className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-bg/70 text-text opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-bg/90 pointer-coarse:hidden"
          >
            <ChevronRight className="size-4" />
          </button>
          <div className="absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5">
            {/* 고른 점은 두 배 길이로 늘어남 */}
            {slides.map((_, k) => (
              <motion.button
                key={k}
                type="button"
                aria-label={`${k + 1}번째 배너`}
                aria-current={k === cur}
                onClick={() => goTo(k)}
                className="h-1.5 rounded-full"
                initial={false}
                animate={{ width: k === cur ? 12 : 6, backgroundColor: k === cur ? 'rgb(255 255 255 / 1)' : 'rgb(255 255 255 / 0.45)' }}
                transition={spring.snappy}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** 배너 편집: 비율 · 사진 넣기(비율대로 자르기) · 링크 · 순서 · 빼기 (바로 적용, 홈 저장 때 함께 저장) */
function BannerDialog({
  open,
  onClose,
  slides,
  ratio,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  slides: Slide[];
  ratio: Ratio;
  onChange: (a: { slides?: Slide[]; ratio?: Ratio }) => void;
}) {
  const ctx = useBlockCtx();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const set = (k: number, patch: Partial<Slide>) => onChange({ slides: slides.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
  const move = (k: number, d: number) => {
    const next = [...slides];
    const [x] = next.splice(k, 1);
    next.splice(k + d, 0, x!);
    onChange({ slides: next });
  };

  return (
    <>
      <Dialog open={open && !file} onClose={onClose} title="배너" description="사진은 차례로 넘어가요. 사진마다 누르면 열릴 주소를 넣을 수 있어요." wide>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-text-muted">비율</span>
            <SegmentedControl label="배너 비율" value={ratio} onChange={(v) => onChange({ ratio: v })} segments={RATIOS} />
          </div>
          <ul className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {slides.map((s, k) => (
                <motion.li
                  key={s.src}
                  layout
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="overflow-hidden"
                >
                  <div className="flex items-center gap-2.5 rounded-xl border border-border bg-bg p-2">
                    <img src={s.src} alt="" className="h-12 shrink-0 rounded-lg object-cover" style={{ aspectRatio: `${ratio} / 1` }} />
                    <input
                      value={s.href}
                      onChange={(e) => set(k, { href: e.target.value })}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        set(k, { href: v && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? `https://${v}` : v });
                      }}
                      placeholder="누르면 열릴 주소 (없어도 돼요)"
                      aria-label={`${k + 1}번째 사진 링크`}
                      className={cn(
                        'h-9 min-w-0 flex-1 rounded-lg border bg-surface px-2.5 text-[13px] outline-none focus:border-accent',
                        s.href && !isSafeHref(s.href) ? 'border-danger' : 'border-border',
                      )}
                    />
                    <div className="flex shrink-0">
                      <IconBtn label="위로" disabled={k === 0} onClick={() => move(k, -1)}>
                        <ArrowUp className="size-3.5" />
                      </IconBtn>
                      <IconBtn label="아래로" disabled={k === slides.length - 1} onClick={() => move(k, 1)}>
                        <ArrowDown className="size-3.5" />
                      </IconBtn>
                      <IconBtn label="빼기" danger onClick={() => onChange({ slides: slides.filter((_, j) => j !== k) })}>
                        <Trash2 className="size-3.5" />
                      </IconBtn>
                    </div>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          <button
            type="button"
            disabled={slides.length >= 10}
            onClick={() => fileRef.current?.click()}
            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ImagePlus className="size-4" />
            사진 넣기 {slides.length > 0 && <span className="text-text-subtle tabular-nums">({slides.length}/10)</span>}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={IMAGE_ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) setFile(f);
            }}
          />
          <div className="flex justify-end">
            <Button variant="primary" onClick={onClose}>
              완료
            </Button>
          </div>
        </div>
      </Dialog>
      <ImageCropDialog
        open={!!file}
        file={file}
        onClose={() => setFile(null)}
        options={{ title: '배너 사진', shape: 'rounded', aspect: Number(ratio), outputWidth: 2400, outputMaxWidth: 2400, quality: 0.88 }}
        onApply={async (r) => {
          if (!ctx?.uid) return toast('사진을 올리려면 로그인해 주세요.', 'danger');
          try {
            const src = await uploadPostBlob(ctx.stackId, ctx.uid, r.blob);
            onChange({ slides: [...slides, { src, href: '' }] });
            setFile(null);
          } catch (e) {
            toast((e as Error).message, 'danger');
          }
        }}
      />
    </>
  );
}

function IconBtn({
  label,
  danger,
  disabled,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'grid size-8 place-items-center rounded-lg text-text-subtle transition-colors enabled:hover:bg-surface-2 disabled:opacity-35',
        danger ? 'enabled:hover:text-danger' : 'enabled:hover:text-text',
      )}
    >
      {children}
    </button>
  );
}
