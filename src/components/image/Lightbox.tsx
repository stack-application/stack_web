import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { animate, AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Layer } from '@/components/ui/Layer';
import { Pop } from '@/components/ui/Swap';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

export interface LightboxImage {
  src: string;
  /** 올렸던 그대로의 원본 주소 (없으면 보여 주는 사진을 내려받음) */
  original?: string;
  /** 글 안의 사진 요소 (열 때 · 닫을 때 그 자리에서 커지고 돌아감) */
  el?: HTMLImageElement | null;
}

/**
 * 사진 크게 보기.
 * - 누른 사진이 제자리에서 커지며 열리고, 닫으면 그 자리로 돌아감 (다른 사진으로 넘겼으면 흐려지며 닫힘)
 * - 넘기기: ← → 키 · 양옆 버튼 · 옆으로 밀기. 닫기: Esc · 바깥 누르기 · 아래로 끌기
 * - 위 오른쪽 내려받기: 지금 보는 사진을 올렸던 그대로 (원본이 따로 없으면 보여 주는 사진, 저장소 사진만)
 */
export function Lightbox({ images, start, onClose }: { images: LightboxImage[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const [dir, setDir] = useState(0);
  const [closing, setClosing] = useState(false);
  const backdrop = useMotionValue(0);
  // 끌기 (아래로 끌면 배경이 옅어짐)
  const dragY = useMotionValue(0);
  const dim = useTransform(() => backdrop.get() * (1 - Math.min(Math.abs(dragY.get()) / 400, 0.6)));
  const count = images.length;
  const go = useCallback(
    (d: -1 | 1) => {
      setIndex((i) => {
        const n = i + d;
        if (n < 0 || n >= count) return i;
        setDir(d);
        return n;
      });
    },
    [count],
  );

  // 닫기: 처음 사진이면 제자리로 돌아가며, 아니면 흐려지며. 배경도 같은 박자로 옅어진 뒤에 닫힘
  const flip = useRef<{ close: () => Promise<void> } | null>(null);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const close = useCallback(async () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    await Promise.all([animate(backdrop, 0, spring.snappy), flip.current?.close() ?? Promise.resolve()]);
    onCloseRef.current();
  }, [backdrop]);

  // 열 때 한 번만: 배경이 진해짐 (닫는 중에 다시 진해지지 않게 따로 둠)
  useEffect(() => {
    animate(backdrop, 1, spring.smooth);
  }, [backdrop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void close();
      } else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, go]);

  // 옆 사진 미리 받아 두기
  useEffect(() => {
    for (const i of [index - 1, index + 1]) if (images[i]) new Image().src = images[i]!.src;
  }, [index, images]);

  const download = originalDownload(images[index]!.original ?? images[index]!.src);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const { offset, velocity } = info;
    if (Math.abs(offset.y) > 110 || Math.abs(velocity.y) > 700) return void close();
    if (Math.abs(offset.x) > 70 || Math.abs(velocity.x) > 500) go(offset.x < 0 ? 1 : -1);
  };

  return (
    <Layer>
      <div role="dialog" aria-modal="true" aria-label="사진 크게 보기" className="fixed inset-0 z-[150] touch-none select-none">
        <motion.div className="absolute inset-0 bg-black/90" style={{ opacity: dim }} onClick={() => void close()} />

        <AnimatePresence initial={false} custom={dir}>
          <Slide
            key={index}
            image={images[index]!}
            dir={dir}
            opening={index === start}
            flipRef={flip}
            dragY={dragY}
            onDragEnd={onDragEnd}
            onBackdrop={() => void close()}
          />
        </AnimatePresence>

        {/* 위: 몇 번째 · 닫기 */}
        <motion.div
          className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3 text-white sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: closing ? 0 : 1 }}
          transition={{ duration: 0.18 }}
        >
          <span className="rounded-full bg-white/10 px-3 py-1 text-[13px] font-medium tabular-nums backdrop-blur-md">
            {count > 1 ? `${index + 1} / ${count}` : ''}
          </span>
          <div className="flex items-center gap-2">
            <Pop show={!!download}>
              {download && (
                <a
                  href={download.href}
                  download={download.name}
                  aria-label="원본 내려받기"
                  title="원본 내려받기"
                  className="pointer-events-auto grid size-10 place-items-center rounded-full bg-white/10 backdrop-blur-md transition-colors hover:bg-white/20"
                >
                  <Download className="size-5" />
                </a>
              )}
            </Pop>
            <button
              type="button"
              aria-label="닫기"
              onClick={() => void close()}
              className="pointer-events-auto grid size-10 place-items-center rounded-full bg-white/10 backdrop-blur-md transition-colors hover:bg-white/20"
            >
              <X className="size-5" />
            </button>
          </div>
        </motion.div>

        {/* 양옆 넘기기 (큰 화면) */}
        {count > 1 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: closing ? 0 : 1 }} transition={{ duration: 0.18 }}>
            <NavButton side="left" disabled={index === 0} onClick={() => go(-1)} />
            <NavButton side="right" disabled={index === count - 1} onClick={() => go(1)} />
          </motion.div>
        )}
      </div>
    </Layer>
  );
}

/**
 * 원본 받을 주소: 저장소 공개 주소에 ?download=이름 → 원본 파일이 그 이름으로 내려받아짐.
 * 크기를 바꾼 주소(render/image)는 원본 주소(object)로, 붙은 변환 값(?width= 등)은 뗌. 저장소 사진이 아니면 null
 */
function originalDownload(src: string): { href: string; name: string } | null {
  let url: URL;
  try {
    url = new URL(src, window.location.href);
  } catch {
    return null;
  }
  const m = /^\/storage\/v1\/(?:object|render\/image)\/public\/(.+)$/.exec(url.pathname);
  if (!m) return null;
  const file = m[1]!.split('/').pop() ?? '';
  let name = 'Stack 사진';
  try {
    name = decodeURIComponent(file) || name;
  } catch {
    name = file || name;
  }
  return { href: `${url.origin}/storage/v1/object/public/${m[1]}?download=${encodeURIComponent(name)}`, name };
}

/** 화면에 맞춘 크기 (작은 사진은 키우지 않음) */
function fitSize(w: number, h: number) {
  const phone = window.innerWidth < 640;
  const maxW = window.innerWidth - (phone ? 16 : 160);
  const maxH = window.innerHeight - (phone ? 120 : 140);
  const k = Math.min(1, maxW / w, maxH / h);
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

function Slide({
  image,
  dir,
  opening,
  flipRef,
  dragY,
  onDragEnd,
  onBackdrop,
}: {
  image: LightboxImage;
  dir: number;
  opening: boolean;
  flipRef: React.RefObject<{ close: () => Promise<void> } | null>;
  dragY: ReturnType<typeof useMotionValue<number>>;
  onDragEnd: (e: unknown, info: PanInfo) => void;
  onBackdrop: () => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  // 열 때 · 닫을 때 글 안 사진 자리와 맞추는 움직임
  const fx = useMotionValue(0);
  const fy = useMotionValue(0);
  const fs = useMotionValue(1);
  const fo = useMotionValue(1);
  const natural = image.el && image.el.naturalWidth ? { w: image.el.naturalWidth, h: image.el.naturalHeight } : null;
  const [size, setSize] = useState(() => (natural ? fitSize(natural.w, natural.h) : null));
  const first = useRef(opening);

  // 글 안 사진 자리 → 화면 가운데 (처음 연 사진만)
  const offsetFrom = (el: HTMLImageElement) => {
    const me = imgRef.current;
    if (!me) return null;
    const o = el.getBoundingClientRect();
    const r = me.getBoundingClientRect();
    if (!o.width || !r.width) return null;
    // 지금 걸린 변형을 빼고 원래 자리 기준으로
    const cx = r.left + r.width / 2 - fx.get();
    const cy = r.top + r.height / 2 - fy.get();
    const w = r.width / fs.get();
    return { x: o.left + o.width / 2 - cx, y: o.top + o.height / 2 - cy, s: o.width / w };
  };

  useLayoutEffect(() => {
    if (!first.current || !image.el) return;
    first.current = false;
    const o = offsetFrom(image.el);
    if (!o) return;
    fx.set(o.x);
    fy.set(o.y);
    fs.set(o.s);
    animate(fx, 0, spring.smooth);
    animate(fy, 0, spring.smooth);
    animate(fs, 1, spring.smooth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 닫기: 처음 연 사진이 글 안에 그대로 있으면 그 자리로, 아니면 작아지며 흐려짐
  useEffect(() => {
    flipRef.current = {
      close: async () => {
        const o = opening && image.el?.isConnected ? offsetFrom(image.el) : null;
        if (o) {
          await Promise.all([
            animate(fx, o.x, spring.snappy),
            animate(fy, o.y, spring.snappy),
            animate(fs, o.s, spring.snappy),
            animate(dragY, 0, spring.snappy),
          ]);
        } else {
          await Promise.all([animate(fs, 0.92, { duration: 0.18 }), animate(fo, 0, { duration: 0.18 })]);
        }
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, opening]);

  return (
    <motion.div
      className="absolute inset-0 grid place-items-center"
      custom={dir}
      initial={{ x: dir * 80, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: dir * -80, opacity: 0, transition: { duration: 0.16 } }}
      transition={spring.smooth}
      onClick={(e) => e.target === e.currentTarget && onBackdrop()}
    >
      <motion.div
        drag
        dragSnapToOrigin
        dragElastic={0.6}
        dragMomentum={false}
        onDragEnd={onDragEnd}
        style={{ y: dragY }}
        className="cursor-grab active:cursor-grabbing"
      >
        <motion.img
          ref={imgRef}
          src={image.src}
          alt=""
          draggable={false}
          onLoad={(e) => !size && setSize(fitSize(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))}
          style={{ x: fx, y: fy, scale: fs, opacity: fo, ...(size ?? {}) }}
          className={cn(
            'block rounded-lg object-contain shadow-[0_24px_60px_rgb(0_0_0/0.45)] will-change-transform',
            !size && 'max-h-[calc(100dvh-140px)] max-w-[calc(100vw-160px)] max-sm:max-w-[calc(100vw-16px)]',
          )}
        />
      </motion.div>
    </motion.div>
  );
}

function NavButton({ side, disabled, onClick }: { side: 'left' | 'right'; disabled: boolean; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={side === 'left' ? '이전 사진' : '다음 사진'}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur-md transition-[background-color,opacity] hover:bg-white/20 disabled:pointer-events-none disabled:opacity-0 sm:grid',
        side === 'left' ? 'left-4' : 'right-4',
      )}
    >
      <Icon className="size-6" />
    </button>
  );
}
