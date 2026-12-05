import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, FlipHorizontal2, FlipVertical2, Grid3x3, ImagePlus, RotateCcw, RotateCw, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Slider } from '@/components/ui/Slider';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { Tooltip } from '@/components/ui/Tooltip';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { clamp, clampOffset, fit, minScale, rotate, zoomAround, type Size, type Vec } from './cropMath';
import { IMAGE_ACCEPT, loadImageFile } from './loadImage';
import { Collapse } from '@/components/ui/Collapse';

export interface CropOptions {
  title?: string;
  /** 틀 모양 (circle 이어도 결과는 정사각형 이미지) */
  shape?: 'circle' | 'rect' | 'rounded';
  /** 고정 비율(가로/세로). null 이면 자유 비율 — 틀 모서리를 끌어 조절 */
  aspect: number | null;
  /** 비율 선택지. 주면 사용자가 고를 수 있음 */
  aspectPresets?: { label: string; value: number | null }[];
  /** 결과 이미지 가로 크기(px). 세로는 비율로 */
  outputWidth: number;
  /** 주면: 틀 안 원본 픽셀만큼(확대 없이) 내보내되 이 너비까지 — outputWidth 대신 (고화질 사진용) */
  outputMaxWidth?: number;
  quality?: number;
}

export interface CropResult {
  blob: Blob;
  type: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

interface Transform {
  quarter: number; // 90° 단위 회전 횟수
  fine: number; // 미세 회전 (-45 ~ 45)
  fx: 1 | -1;
  fy: 1 | -1;
  zoom: number; // 1 = 틀을 꼭 맞게 덮는 배율
  pan: Vec; // 사진 중심 위치 ÷ 틀 너비
}

const INITIAL: Transform = { quarter: 0, fine: 0, fx: 1, fy: 1, zoom: 1, pan: { x: 0, y: 0 } };
const MAX_ZOOM = 10;
const PAD = 20; // 편집 영역 안쪽 여백
const MIN_FRAME = 64; // 틀 최소 크기
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * 창 크기에서 편집 영역으로 쓸 수 있는 최대 크기.
 * reserve: 편집 영역 아래 추가로 들어가는 줄(비율 선택 등)의 높이 → 창이 화면을 넘지 않게
 */
function useAvailableArea(reserve = 0): Size {
  const get = () => ({ w: Math.min(window.innerWidth - 24 - 48, 920), h: clamp(window.innerHeight - 380 - reserve, 200, 640) });
  const [a, setA] = useState(get);
  useEffect(() => {
    const on = () => setA(get());
    window.addEventListener('resize', on);
    on();
    return () => window.removeEventListener('resize', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reserve]);
  return a;
}

/**
 * 공용 사진 자르기.
 * - 편집 영역은 원본 비율에 맞춰 창을 꽉 채움 (세로 사진은 세로로, 가로 사진은 가로로)
 * - 끌어서 이동 · 휠(커서 기준) / 핀치 / 슬라이더 / 더블클릭 확대 · 90° 회전 · 미세 회전 · 좌우/상하 뒤집기
 * - 자유 비율이면 틀 모서리를 끌어 크기 조절, 비율 선택지 제공 가능
 * - 3분할 격자, 실시간 미리보기, 해상도 부족 경고, 다른 사진으로 바꾸기, 끌어다 놓기, 키보드 조작
 * - 회전해도 틀 안에 빈 공간이 생기지 않도록 위치·배율을 정확히 제한
 */
export function ImageCropDialog({
  open,
  file,
  onClose,
  onApply,
  options,
}: {
  open: boolean;
  file: File | null;
  onClose: () => void;
  onApply: (result: CropResult) => Promise<void>;
  options: CropOptions;
}) {
  const [source, setSource] = useState<File | null>(file);
  const [loaded, setLoaded] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setSource(file);
  }, [open, file]);

  useEffect(() => {
    if (!open || !source) return;
    let cancelled = false;
    setLoaded(null);
    setError(null);
    loadImageFile(source)
      .then((r) => {
        if (cancelled) URL.revokeObjectURL(r.url);
        else setLoaded(r);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [open, source]);

  // 닫히면 메모리 정리
  useEffect(() => {
    if (open || !loaded) return;
    const t = window.setTimeout(() => {
      URL.revokeObjectURL(loaded.url);
      setLoaded(null);
    }, 300);
    return () => window.clearTimeout(t);
  }, [open, loaded]);

  const pick = (f: File | undefined) => f && setSource(f);

  return (
    <Dialog open={open} onClose={() => !applying && onClose()} dismissable={!applying} title={options.title ?? '사진 편집'} fitContent>
      <input
        ref={pickRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Swap id={loaded ? `ready:${loaded.url}` : error ? 'error' : 'loading'}>
        {loaded ? (
          <Editor
            key={loaded.url}
            img={loaded.img}
            options={options}
            applying={applying}
            onPickAnother={() => pickRef.current?.click()}
            onDropFile={pick}
            onCancel={onClose}
            onApply={async (result) => {
              setApplying(true);
              try {
                await onApply(result);
              } finally {
                setApplying(false);
              }
            }}
          />
        ) : error ? (
          <div className="flex w-[min(360px,calc(100vw-72px))] flex-col items-center gap-4 py-10 text-center">
            <CircleAlert className="size-8 text-danger" />
            <p className="text-sm text-text-muted">{error}</p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose}>
                닫기
              </Button>
              <Button variant="primary" icon={<ImagePlus className="size-4" />} onClick={() => pickRef.current?.click()}>
                다른 사진 고르기
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid h-64 w-[min(360px,calc(100vw-72px))] place-items-center">
            <Spinner className="size-6 text-text-muted" />
          </div>
        )}
      </Swap>
    </Dialog>
  );
}

function Editor({
  img,
  options,
  applying,
  onPickAnother,
  onDropFile,
  onCancel,
  onApply,
}: {
  img: HTMLImageElement;
  options: CropOptions;
  applying: boolean;
  onPickAnother: () => void;
  onDropFile: (f: File | undefined) => void;
  onCancel: () => void;
  onApply: (r: CropResult) => Promise<void>;
}) {
  const imgSize = useMemo<Size>(() => ({ w: img.naturalWidth, h: img.naturalHeight }), [img]);
  const avail = useAvailableArea(options.aspectPresets ? 44 : 0);
  const [t, setT] = useState<Transform>(INITIAL);
  const [aspect, setAspect] = useState<number | null>(options.aspect);
  /** 사용자가 손잡이로 조절한 틀 크기 (없으면 가능한 가장 크게) */
  const [userFrame, setUserFrame] = useState<Size | null>(null);
  const [resizeAxis, setResizeAxis] = useState<'both' | 'x' | 'y'>('both');
  const [interacting, setInteracting] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const circle = options.shape === 'circle';
  /** 잘리는 영역 모양: 원 / 둥근 사각형(Stack 로고) / 사각형 */
  const radius = circle ? '9999px' : options.shape === 'rounded' ? '22%' : 0;

  // ── 배치 계산 ────────────────────────────────────────────────
  const rotation = t.quarter * 90 + t.fine;
  const turned = t.quarter % 2 !== 0;
  const imgAspect = turned ? imgSize.h / imgSize.w : imgSize.w / imgSize.h;

  // 편집 영역: 원본(회전 반영) 비율에 맞춰 가능한 가장 크게. 너무 가늘어지지 않게 최소 크기 보장
  const stage = useMemo<Size>(() => {
    const s = fit(imgAspect, avail);
    return { w: Math.round(clamp(s.w, Math.min(avail.w, 300), avail.w)), h: Math.round(clamp(s.h, Math.min(avail.h, 240), avail.h)) };
  }, [imgAspect, avail]);

  const inner: Size = { w: stage.w - PAD * 2, h: stage.h - PAD * 2 };
  const frame = useMemo<Size>(() => {
    if (aspect) {
      const max = fit(aspect, inner);
      if (!userFrame) return max;
      const w = clamp(userFrame.w, Math.min(MIN_FRAME, max.w), max.w);
      return { w, h: w / aspect };
    }
    if (userFrame) return { w: clamp(userFrame.w, MIN_FRAME, inner.w), h: clamp(userFrame.h, MIN_FRAME, inner.h) };
    return fit(imgAspect, inner);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect, userFrame, inner.w, inner.h, imgAspect]);

  const minS = minScale(imgSize, frame, rotation);
  const scale = minS * t.zoom;
  const offset = clampOffset({ x: t.pan.x * frame.w, y: t.pan.y * frame.w }, scale, rotation, imgSize, frame);

  // 최신 값을 이벤트 처리기에서 쓰기 위해
  const live = useRef({ t, frame, minS, scale, offset, rotation, stage });
  live.current = { t, frame, minS, scale, offset, rotation, stage };

  const commit = useCallback(
    (next: Partial<Transform> & { offsetPx?: Vec }) => {
      setT((prev) => {
        const merged = { ...prev, ...next };
        if (next.offsetPx) {
          const { frame: f } = live.current;
          const rot = merged.quarter * 90 + merged.fine;
          const s = minScale(imgSize, f, rot) * merged.zoom;
          const o = clampOffset(next.offsetPx, s, rot, imgSize, f);
          merged.pan = { x: o.x / f.w, y: o.y / f.w };
        }
        return merged;
      });
    },
    [imgSize],
  );

  const zoomTo = useCallback(
    (zoom: number, point: Vec = { x: 0, y: 0 }) => {
      const { t: cur, minS: m, offset: o } = live.current;
      const z = clamp(zoom, 1, MAX_ZOOM);
      commit({ zoom: z, offsetPx: zoomAround(o, m * cur.zoom, m * z, point) });
    },
    [commit],
  );

  // 화면 좌표 → 틀 중심 기준 좌표
  const toFrame = (clientX: number, clientY: number): Vec => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  };

  // ── 끌기 · 핀치 ──────────────────────────────────────────────
  const pointers = useRef(new Map<number, Vec>());
  const pinch = useRef<{ dist: number; mid: Vec } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).dataset.handle) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setInteracting(true);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [Vec, Vec];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { t: cur, minS: m, offset: o } = live.current;

    if (pointers.current.size === 1) {
      commit({ offsetPx: { x: o.x + e.clientX - prev.x, y: o.y + e.clientY - prev.y } });
    } else if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as [Vec, Vec];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = clamp(cur.zoom * (dist / pinch.current.dist), 1, MAX_ZOOM);
      const p = toFrame(mid.x, mid.y);
      const zoomed = zoomAround(o, m * cur.zoom, m * z, p);
      commit({ zoom: z, offsetPx: { x: zoomed.x + mid.x - pinch.current.mid.x, y: zoomed.y + mid.y - pinch.current.mid.y } });
      pinch.current = { dist, mid };
    }
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) setInteracting(false);
  };

  // ── 휠 (커서 위치 기준 확대) — 페이지 스크롤을 막아야 하므로 passive: false ──
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let timer: number | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setInteracting(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setInteracting(false), 180);
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
      zoomTo(live.current.t.zoom * factor, toFrame(e.clientX, e.clientY));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(timer);
    };
  }, [zoomTo]);

  // ── 틀 손잡이 끌기 (가운데 기준으로 대칭) ──
  // 사진은 화면에서 그대로 두고 틀만 바뀌도록 배율·위치를 새 틀 기준으로 다시 계산한다
  const onHandleMove = (e: React.PointerEvent) => {
    if (!resizing) return;
    const p = toFrame(e.clientX, e.clientY);
    const { stage: st, frame: f, scale: S, offset: o, rotation: rot } = live.current;
    const maxW = st.w - PAD * 2;
    const maxH = st.h - PAD * 2;
    let next: Size;
    if (aspect) {
      // 비율 고정: 꼭짓점(원형이면 원을 감싸는 정사각형의 꼭짓점)이 커서에 오도록, 가로·세로 중 큰 쪽 기준
      const half = Math.max(Math.abs(p.x), Math.abs(p.y) * aspect);
      const max = fit(aspect, { w: maxW, h: maxH });
      const w = clamp(half * 2, Math.min(MIN_FRAME, max.w), max.w);
      next = { w, h: w / aspect };
    } else {
      next = {
        w: resizeAxis === 'y' ? f.w : clamp(Math.abs(p.x) * 2, MIN_FRAME, maxW),
        h: resizeAxis === 'x' ? f.h : clamp(Math.abs(p.y) * 2, MIN_FRAME, maxH),
      };
    }
    setUserFrame(next);
    const m = minScale(imgSize, next, rot);
    const zoom = clamp(S / m, 1, MAX_ZOOM);
    const off = clampOffset(o, m * zoom, rot, imgSize, next);
    setT((prev) => ({ ...prev, zoom, pan: { x: off.x / next.w, y: off.y / next.w } }));
  };

  // ── 도구 ────────────────────────────────────────────────────
  const rotateQuarter = (dir: 1 | -1) => commit({ quarter: t.quarter + dir, offsetPx: rotate(offset, dir * 90) });
  const reset = () => {
    setT({ ...INITIAL });
    setUserFrame(null);
    setAspect(options.aspect);
  };
  const changed =
    t.quarter !== 0 ||
    t.fine !== 0 ||
    t.fx !== 1 ||
    t.fy !== 1 ||
    t.zoom !== 1 ||
    t.pan.x !== 0 ||
    t.pan.y !== 0 ||
    userFrame !== null ||
    aspect !== options.aspect;

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const map: Record<string, () => void> = {
      // 사진이 누른 방향으로 움직임
      ArrowLeft: () => commit({ offsetPx: { x: offset.x - step, y: offset.y } }),
      ArrowRight: () => commit({ offsetPx: { x: offset.x + step, y: offset.y } }),
      ArrowUp: () => commit({ offsetPx: { x: offset.x, y: offset.y - step } }),
      ArrowDown: () => commit({ offsetPx: { x: offset.x, y: offset.y + step } }),
      '+': () => zoomTo(t.zoom * 1.15),
      '=': () => zoomTo(t.zoom * 1.15),
      '-': () => zoomTo(t.zoom / 1.15),
      r: () => rotateQuarter(1),
      R: () => rotateQuarter(-1),
      '0': reset,
    };
    const fn = map[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  // ── 결과 정보 ───────────────────────────────────────────────
  const sourcePx = frame.w / scale; // 틀에 들어오는 원본 가로 픽셀 수
  const outW = options.outputMaxWidth ? Math.max(1, Math.min(options.outputMaxWidth, Math.round(sourcePx))) : options.outputWidth;
  const outH = Math.round((outW * frame.h) / frame.w);
  const lowRes = useLowResWarning(sourcePx / outW);

  const exportCrop = async () => {
    const blob = await renderCrop(img, imgSize, { offset, scale, rotation, fx: t.fx, fy: t.fy }, frame, outW, outH, options.quality ?? 0.9);
    await onApply({ ...blob, width: outW, height: outH });
  };

  const imageTransform = `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${scale * t.fx}, ${scale * t.fy})`;
  const smooth = !interacting && !resizing;

  return (
    <div className="flex flex-col gap-4" style={{ width: Math.max(stage.w, Math.min(360, avail.w)) }}>
      {/* 편집 영역 */}
      <motion.div
        ref={stageRef}
        role="application"
        aria-label="사진 편집 영역. 끌어서 이동, 휠로 확대, 방향키로 이동, +/- 로 확대, R 로 회전"
        tabIndex={0}
        className={cn(
          'relative mx-auto touch-none overflow-hidden rounded-xl bg-bg outline-offset-2 select-none',
          interacting ? 'cursor-grabbing' : 'cursor-grab',
        )}
        initial={false}
        animate={{ width: stage.w, height: stage.h }}
        transition={spring.smooth}
        style={{
          backgroundImage:
            'linear-gradient(45deg, var(--c-surface-2) 25%, transparent 25%), linear-gradient(-45deg, var(--c-surface-2) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--c-surface-2) 75%), linear-gradient(-45deg, transparent 75%, var(--c-surface-2) 75%)',
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => (resizing ? onHandleMove(e) : onPointerMove(e))}
        onPointerUp={(e) => {
          onPointerEnd(e);
          setResizing(false);
        }}
        onPointerCancel={(e) => {
          onPointerEnd(e);
          setResizing(false);
        }}
        onDoubleClick={(e) => (t.zoom < 1.8 ? zoomTo(2.2, toFrame(e.clientX, e.clientY)) : commit({ zoom: 1, offsetPx: { x: 0, y: 0 } }))}
        onKeyDown={onKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onDropFile(e.dataTransfer.files?.[0]);
        }}
      >
        <img
          src={img.src}
          alt=""
          draggable={false}
          className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
          style={{
            width: imgSize.w,
            height: imgSize.h,
            transform: imageTransform,
            transformOrigin: 'center',
            transition: smooth ? `transform 380ms ${EASE}` : 'none',
            willChange: 'transform',
          }}
        />

        {/* 틀: 얇은 테두리(원형이면 원을 감싸는 정사각형) + 모서리 꺾쇠 */}
        <div
          className="pointer-events-none absolute top-1/2 left-1/2"
          style={{
            width: frame.w,
            height: frame.h,
            transform: 'translate(-50%, -50%)',
            outline: '1px solid rgb(255 255 255 / 0.5)',
            transition: smooth ? `width 380ms ${EASE}, height 380ms ${EASE}` : 'none',
          }}
        >
          {/* 잘리는 영역 바깥은 어둡게 (원형이면 원 바깥 전부) */}
          <div className="absolute inset-0" style={{ borderRadius: radius, boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.58)' }} />
          {/* 3분할 격자 */}
          <motion.div
            className="absolute inset-0 overflow-hidden"
            style={{ borderRadius: radius }}
            initial={false}
            animate={{ opacity: showGrid || interacting || resizing ? 1 : 0 }}
            transition={{ duration: 0.2 }}
          >
            {[1, 2].map((i) => (
              <div key={`v${i}`} className="absolute inset-y-0 w-px bg-white/45" style={{ left: `${(i * 100) / 3}%` }} />
            ))}
            {[1, 2].map((i) => (
              <div key={`h${i}`} className="absolute inset-x-0 h-px bg-white/45" style={{ top: `${(i * 100) / 3}%` }} />
            ))}
          </motion.div>

          {/* 틀 크기 조절 손잡이: 모서리는 ㄱ자 꺾쇠, 자유 비율이면 변 가운데 막대 */}
          {handlesFor(!aspect).map((h) => (
            <motion.span
              key={h.id}
              data-handle="1"
              aria-hidden
              onPointerDown={(e) => {
                e.stopPropagation();
                stageRef.current?.setPointerCapture(e.pointerId);
                setResizeAxis(h.axis);
                setResizing(true);
              }}
              initial={false}
              animate={{ scale: resizing && resizeAxis === h.axis ? 1.08 : 1 }}
              transition={spring.snappy}
              className={cn('pointer-events-auto absolute touch-none', h.cursor)}
              style={{ left: h.left, top: h.top, width: HIT, height: HIT, x: '-50%', y: '-50%' }}
            >
              <span data-handle="1" className="absolute drop-shadow-[0_1px_2px_rgb(0_0_0/0.45)]" style={bracketStyle(h)} />
            </motion.span>
          ))}
        </div>

        {/* 끌어다 놓기 */}
        <motion.div
          className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55 text-sm font-medium text-white"
          initial={false}
          animate={{ opacity: dragOver ? 1 : 0 }}
        >
          놓으면 이 사진으로 바꿔요
        </motion.div>
      </motion.div>

      {/* 비율 선택 */}
      {options.aspectPresets && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {options.aspectPresets.map((p) => {
            const on = aspect === p.value;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setAspect(p.value);
                  setUserFrame(null);
                }}
                className={cn(
                  'relative h-7 rounded-full px-3 text-xs font-medium transition-colors duration-150',
                  on ? 'text-on-accent' : 'text-text-muted hover:text-text',
                )}
              >
                {on && (
                  <motion.span
                    layoutId="crop-aspect"
                    layoutDependency={aspect}
                    className="absolute inset-0 z-0 rounded-full bg-accent"
                    transition={spring.snappy}
                  />
                )}
                <span className="relative z-[1]">{p.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 확대 · 회전 */}
      <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-5">
        <Control
          label="확대"
          value={
            <>
              <AnimatedNumber value={Math.round(t.zoom * 100)} />%
            </>
          }
        >
          <IconTool label="축소" onClick={() => zoomTo(t.zoom / 1.25)}>
            <ZoomOut className="size-4" />
          </IconTool>
          <Slider
            label="확대"
            min={1}
            max={MAX_ZOOM}
            value={t.zoom}
            onChange={(v) => {
              setInteracting(true);
              zoomTo(v);
            }}
            onCommit={() => setInteracting(false)}
          />
          <IconTool label="확대" onClick={() => zoomTo(t.zoom * 1.25)}>
            <ZoomIn className="size-4" />
          </IconTool>
        </Control>
        <Control
          label="기울기"
          value={
            <>
              <AnimatedNumber value={Math.round(t.fine)} format={(n) => (n > 0 ? `+${n}` : String(n))} />°
            </>
          }
        >
          <Slider
            label="기울기"
            min={-45}
            max={45}
            step={0.5}
            center
            value={t.fine}
            onChange={(v) => {
              setInteracting(true);
              commit({ fine: v, offsetPx: offset });
            }}
            onCommit={() => setInteracting(false)}
          />
        </Control>
      </div>

      {/* 도구 */}
      <div className="flex flex-wrap items-center justify-center gap-1">
        <IconTool label="왼쪽으로 90° 회전" shortcut="Shift R" onClick={() => rotateQuarter(-1)}>
          <RotateCcw className="size-4" />
        </IconTool>
        <IconTool label="오른쪽으로 90° 회전" shortcut="R" onClick={() => rotateQuarter(1)}>
          <RotateCw className="size-4" />
        </IconTool>
        <IconTool label="좌우 뒤집기" active={t.fx === -1} onClick={() => commit({ fx: t.fx === 1 ? -1 : 1 })}>
          <FlipHorizontal2 className="size-4" />
        </IconTool>
        <IconTool label="상하 뒤집기" active={t.fy === -1} onClick={() => commit({ fy: t.fy === 1 ? -1 : 1 })}>
          <FlipVertical2 className="size-4" />
        </IconTool>
        <IconTool label="격자 보기" active={showGrid} onClick={() => setShowGrid((v) => !v)}>
          <Grid3x3 className="size-4" />
        </IconTool>
        <span className="mx-1 h-5 w-px bg-border" />
        <IconTool label="처음으로" shortcut="0" disabled={!changed} onClick={reset}>
          <Undo2 className="size-4" />
        </IconTool>
        <IconTool label="다른 사진" onClick={onPickAnother}>
          <ImagePlus className="size-4" />
        </IconTool>
      </div>

      {/* 미리보기 · 결과 정보 · 버튼 */}
      {/* 자리가 모자라면 버튼이 다음 줄(오른쪽)로 — 옆으로 넘쳐 창이 밀리지 않게 */}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
          <Preview
            img={img}
            imgSize={imgSize}
            frame={frame}
            radius={radius}
            smooth={smooth}
            offset={offset}
            scale={scale}
            rotation={rotation}
            fx={t.fx}
            fy={t.fy}
          />
          <div className="min-w-0 text-xs">
            <p className="whitespace-nowrap text-text-muted tabular-nums">
              결과 {outW} × {outH}
            </p>
            <AnimatePresence initial={false}>
              {lowRes && (
                <Collapse
                  key="lowres"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                >
                  <p className="flex items-center gap-1 pt-0.5 text-warning">
                    <CircleAlert className="size-3.5 shrink-0" />
                    원본 해상도가 낮아 조금 흐릿할 수 있어요
                  </p>
                </Collapse>
              )}
            </AnimatePresence>
          </div>
        </div>
        <div className="ml-auto flex shrink-0 gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={applying}>
            취소
          </Button>
          <Button variant="primary" loading={applying} onClick={exportCrop}>
            적용
          </Button>
        </div>
      </div>
    </div>
  );
}

const HIT = 44; // 손잡이를 잡을 수 있는 영역
const BRACKET = 24; // 꺾쇠 길이
const THICK = 4; // 꺾쇠 두께

interface Handle {
  id: string;
  left: string;
  top: string;
  axis: 'both' | 'x' | 'y';
  cursor: string;
  /** 꺾쇠가 향하는 방향: -1 왼쪽/위, 1 오른쪽/아래, 0 가운데(변 막대) */
  sx: -1 | 0 | 1;
  sy: -1 | 0 | 1;
}

/** 손잡이 위치: 틀(원형이면 원을 감싸는 정사각형)의 꼭짓점, 자유 비율이면 변 가운데도 */
function handlesFor(free: boolean): Handle[] {
  const corners: Handle[] = [
    { id: 'tl', left: '0%', top: '0%', axis: 'both', cursor: 'cursor-nwse-resize', sx: -1, sy: -1 },
    { id: 'tr', left: '100%', top: '0%', axis: 'both', cursor: 'cursor-nesw-resize', sx: 1, sy: -1 },
    { id: 'bl', left: '0%', top: '100%', axis: 'both', cursor: 'cursor-nesw-resize', sx: -1, sy: 1 },
    { id: 'br', left: '100%', top: '100%', axis: 'both', cursor: 'cursor-nwse-resize', sx: 1, sy: 1 },
  ];
  if (!free) return corners;
  return [
    ...corners,
    { id: 't', left: '50%', top: '0%', axis: 'y', cursor: 'cursor-ns-resize', sx: 0, sy: -1 },
    { id: 'b', left: '50%', top: '100%', axis: 'y', cursor: 'cursor-ns-resize', sx: 0, sy: 1 },
    { id: 'l', left: '0%', top: '50%', axis: 'x', cursor: 'cursor-ew-resize', sx: -1, sy: 0 },
    { id: 'r', left: '100%', top: '50%', axis: 'x', cursor: 'cursor-ew-resize', sx: 1, sy: 0 },
  ];
}

/** 꺾쇠(모서리) / 막대(변) 모양 — 안쪽 가장자리가 틀 선에 닿고 바깥으로 두께만큼 나옴 */
function bracketStyle(h: Handle): React.CSSProperties {
  const c = HIT / 2; // 잡는 영역의 가운데 = 틀의 꼭짓점(또는 변 가운데)
  const line = `${THICK}px solid #fff`;
  if (h.sx !== 0 && h.sy !== 0) {
    return {
      width: BRACKET,
      height: BRACKET,
      left: h.sx < 0 ? c - THICK : c + THICK - BRACKET,
      top: h.sy < 0 ? c - THICK : c + THICK - BRACKET,
      borderTop: h.sy < 0 ? line : undefined,
      borderBottom: h.sy > 0 ? line : undefined,
      borderLeft: h.sx < 0 ? line : undefined,
      borderRight: h.sx > 0 ? line : undefined,
    };
  }
  // 변 가운데 막대
  return h.sx === 0
    ? { width: BRACKET, height: THICK, left: c - BRACKET / 2, top: h.sy < 0 ? c - THICK : c, background: '#fff' }
    : { width: THICK, height: BRACKET, left: h.sx < 0 ? c - THICK : c, top: c - BRACKET / 2, background: '#fff' };
}

/**
 * 해상도 경고: 기준선 근처에서 깜빡이지 않도록
 * - 두 단계 기준 (90% 아래로 떨어지면 표시, 95% 위로 올라오면 숨김)
 * - 상태가 0.15초 유지될 때만 반영 (확대 슬라이더를 움직이는 동안 들락날락하지 않게)
 */
function useLowResWarning(ratio: number) {
  const [show, setShow] = useState(ratio < 0.9);
  const want = show ? ratio < 0.95 : ratio < 0.9;
  useEffect(() => {
    if (want === show) return;
    const t = window.setTimeout(() => setShow(want), 150);
    return () => window.clearTimeout(t);
  }, [want, show]);
  return show;
}

function Control({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs text-text-muted">
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </div>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}

function IconTool({
  label,
  shortcut,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip label={label} shortcut={shortcut} side="top">
      <motion.button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        whileTap={disabled ? undefined : { scale: 0.9 }}
        transition={spring.snappy}
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-lg transition-colors duration-150 disabled:opacity-35',
          active ? 'bg-accent-soft text-accent' : 'text-text-muted enabled:hover:bg-surface-2 enabled:hover:text-text',
        )}
      >
        {children}
      </motion.button>
    </Tooltip>
  );
}

/** 결과 미리보기: 편집 영역과 같은 변환을 작은 크기로 */
function Preview({
  img,
  imgSize,
  frame,
  radius,
  smooth,
  offset,
  scale,
  rotation,
  fx,
  fy,
}: {
  img: HTMLImageElement;
  imgSize: Size;
  frame: Size;
  radius: string | number;
  smooth: boolean;
  offset: Vec;
  scale: number;
  rotation: number;
  fx: number;
  fy: number;
}) {
  const box = fit(frame.w / frame.h, { w: 72, h: 56 });
  const k = box.w / frame.w;
  // 바깥 칸은 크기 고정 (틀 비율이 바뀌어도 창 높이가 변하지 않게 → 창이 흔들리지 않음), 안쪽만 비율대로
  return (
    <div className="grid h-14 w-[72px] shrink-0 place-items-center">
      <div
        aria-label="미리보기"
        className="relative overflow-hidden border border-border bg-bg"
        style={{ width: box.w, height: box.h, borderRadius: radius || 6 }}
      >
        <img
          src={img.src}
          alt=""
          draggable={false}
          className="absolute top-1/2 left-1/2 max-w-none"
          style={{
            width: imgSize.w,
            height: imgSize.h,
            transform: `translate(-50%, -50%) translate(${offset.x * k}px, ${offset.y * k}px) rotate(${rotation}deg) scale(${scale * k * fx}, ${scale * k * fy})`,
            transition: smooth ? `transform 380ms ${EASE}` : 'none',
          }}
        />
      </div>
    </div>
  );
}

/** 잘린 결과를 캔버스에 그려 이미지 파일로 (webp, 못 만들면 jpg) */
async function renderCrop(
  img: HTMLImageElement,
  imgSize: Size,
  v: { offset: Vec; scale: number; rotation: number; fx: number; fy: number },
  frame: Size,
  outW: number,
  outH: number,
  quality: number,
): Promise<{ blob: Blob; type: 'image/webp' | 'image/jpeg' }> {
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이미지를 만들 수 없어요.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const k = outW / frame.w;
  const s = v.scale * k; // 원본 1px → 결과 px

  // 크게 줄일 때는 먼저 고품질로 축소해 두면 계단 현상이 줄어든다
  let source: CanvasImageSource = img;
  let drawScale = s;
  if (s < 0.5 && 'createImageBitmap' in window) {
    try {
      source = await createImageBitmap(img, {
        resizeWidth: Math.max(1, Math.round(imgSize.w * s)),
        resizeHeight: Math.max(1, Math.round(imgSize.h * s)),
        resizeQuality: 'high',
      });
      drawScale = 1;
    } catch {
      /* 지원하지 않으면 원본으로 */
    }
  }
  const sw = drawScale === 1 ? imgSize.w * s : imgSize.w;
  const sh = drawScale === 1 ? imgSize.h * s : imgSize.h;

  ctx.translate(outW / 2 + v.offset.x * k, outH / 2 + v.offset.y * k);
  ctx.rotate((v.rotation * Math.PI) / 180);
  ctx.scale(drawScale * v.fx, drawScale * v.fy);
  ctx.drawImage(source, -sw / 2, -sh / 2, sw, sh);
  if (source !== img && 'close' in source) (source as ImageBitmap).close();

  const toBlob = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
  const webp = await toBlob('image/webp');
  if (webp && webp.type === 'image/webp') return { blob: webp, type: 'image/webp' };
  // 흰 배경 위에 다시 (jpg 는 투명도가 없음)
  const flat = document.createElement('canvas');
  flat.width = outW;
  flat.height = outH;
  const fctx = flat.getContext('2d')!;
  fctx.fillStyle = '#ffffff';
  fctx.fillRect(0, 0, outW, outH);
  fctx.drawImage(canvas, 0, 0);
  const jpg = await new Promise<Blob | null>((res) => flat.toBlob(res, 'image/jpeg', quality));
  if (!jpg) throw new Error('이미지를 만들 수 없어요.');
  return { blob: jpg, type: 'image/jpeg' };
}
