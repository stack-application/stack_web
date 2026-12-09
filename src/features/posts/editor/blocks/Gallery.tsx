import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, ImagePlus, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { toast } from '@/components/ui/Toaster';
import { isOriginalImageUrl, isPostMediaUrl, uploadPostImage } from '@/features/posts/api';
import { isImageFile } from '@/features/posts/files';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { useBlockCtx } from './context';

export interface GalleryImage {
  src: string;
  width: number | null;
  height: number | null;
  /** 올렸던 그대로의 원본 (크게 보기의 '원본 내려받기') */
  original?: string;
}
/** 한 갤러리에 넣을 수 있는 사진 수 */
export const GALLERY_MAX = 20;

/** 저장된 값 거르기: 우리 저장소 사진만, 크기는 알맞은 숫자만 (sanitizeDoc) */
export function cleanGalleryImages(v: unknown): GalleryImage[] {
  if (!Array.isArray(v)) return [];
  const size = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x > 0 && x <= 10000 ? x : null);
  return v
    .filter(
      (x): x is { src: string; width?: unknown; height?: unknown; original?: unknown } =>
        !!x && typeof x === 'object' && isPostMediaUrl((x as { src?: unknown }).src),
    )
    .slice(0, GALLERY_MAX)
    .map((x) => {
      const width = size(x.width);
      const height = size(x.height);
      return {
        src: x.src,
        width: width && height ? width : null,
        height: width && height ? height : null,
        ...(isOriginalImageUrl(x.original) ? { original: x.original } : {}),
      };
    });
}

/** 여러 장을 몇 칸으로 놓을지: 1장 → 원래 비율 한 장, 2 · 4장 → 2칸, 나머지 → 3칸 */
const columns = (n: number) => (n <= 1 ? 1 : n === 2 || n === 4 ? 2 : 3);

/** 함께 올리기 (3장씩, 고른 순서대로. 실패한 것은 알리고 빠짐) */
export async function uploadImages(files: File[], up: (f: File) => Promise<GalleryImage>, onDone?: () => void): Promise<GalleryImage[]> {
  const out: (GalleryImage | null)[] = new Array(files.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      try {
        if (!isImageFile(files[i]!)) throw new Error('갤러리에는 사진만 넣을 수 있어요.');
        out[i] = await up(files[i]!);
      } catch (e) {
        toast((e as Error).message, 'danger');
      } finally {
        onDone?.();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
  return out.filter((x): x is GalleryImage => !!x);
}

/** 갤러리: 사진 여러 장을 한 묶음으로 (바둑판, 누르면 크게 보며 넘기기) */
export const Gallery = Node.create({
  name: 'gallery',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      images: {
        default: [] as GalleryImage[],
        parseHTML: (el) => {
          try {
            return cleanGalleryImages(JSON.parse(el.getAttribute('data-images') ?? '[]'));
          } catch {
            return [];
          }
        },
        renderHTML: (a) => ({ 'data-images': JSON.stringify(a.images ?? []) }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-gallery]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-gallery': '' })],
  addNodeView: () => ReactNodeViewRenderer(GalleryView),
});

function GalleryView({ node, editor, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const images = (node.attrs.images ?? []) as GalleryImage[];
  const editing = editor.isEditable;
  const ctx = useBlockCtx();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(0);
  // 올리는 동안 다른 곳을 고쳐도 최신 사진 목록에 더하게
  const latest = useRef(images);
  latest.current = images;

  if (!editing && images.length === 0) return <NodeViewWrapper />;

  const set = (next: GalleryImage[]) => (next.length ? updateAttributes({ images: next }) : deleteNode());
  const move = (i: number, d: -1 | 1) => {
    const next = [...images];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    set(next);
  };
  const add = async (files: File[]) => {
    if (!ctx?.uid) return;
    const room = GALLERY_MAX - images.length;
    if (files.length > room) toast(`갤러리에는 사진을 ${GALLERY_MAX}장까지 넣을 수 있어요.`, 'danger');
    const pick = files.slice(0, Math.max(0, room));
    if (!pick.length) return;
    setPending((n) => n + pick.length);
    const uid = ctx.uid;
    const up = ctx.uploadImage ?? ((f: File) => uploadPostImage(ctx.stackId, uid, f));
    const got = await uploadImages(pick, up, () => setPending((n) => n - 1));
    if (got.length && !editor.isDestroyed) updateAttributes({ images: [...latest.current, ...got].slice(0, GALLERY_MAX) });
  };

  const total = images.length + pending;
  const cols = columns(total);
  const single = total === 1 && images.length === 1;
  const one = images[0];

  return (
    <NodeViewWrapper className="gallery-block my-3" contentEditable={false}>
      <div className={cn('rounded-xl transition-shadow', selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg')}>
        <div className="gallery-grid grid gap-1 overflow-hidden rounded-xl" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          <AnimatePresence initial={false} mode="popLayout">
            {images.map((img, i) => (
              <motion.div
                key={img.src}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={spring.smooth}
                className="relative overflow-hidden bg-surface-2"
                style={{
                  aspectRatio: single && one?.width && one.height ? `${one.width} / ${one.height}` : total === 2 ? '4 / 5' : '1 / 1',
                  maxHeight: single ? 640 : undefined,
                }}
              >
                <img
                  src={img.src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  {...(editing ? {} : { 'data-zoomable': '' })}
                  {...(img.original ? { 'data-original': img.original } : {})}
                  className={cn('gallery-img', single ? 'object-contain' : 'object-cover')}
                />
                {editing && (
                  <div className="absolute inset-x-1.5 top-1.5 flex items-center justify-between gap-1">
                    <span className="flex gap-1">
                      {i > 0 && (
                        <TileButton label="앞으로" onClick={() => move(i, -1)}>
                          <ChevronLeft />
                        </TileButton>
                      )}
                      {i < images.length - 1 && (
                        <TileButton label="뒤로" onClick={() => move(i, 1)}>
                          <ChevronRight />
                        </TileButton>
                      )}
                    </span>
                    <TileButton label="이 사진 빼기" onClick={() => set(images.filter((_, k) => k !== i))}>
                      <X />
                    </TileButton>
                  </div>
                )}
              </motion.div>
            ))}
            {Array.from({ length: pending }, (_, i) => (
              <motion.div
                key={`up-${i}`}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={spring.smooth}
                className="animate-pulse bg-surface-2"
                style={{ aspectRatio: total === 2 ? '4 / 5' : '1 / 1' }}
              />
            ))}
          </AnimatePresence>
        </div>
        {editing && (
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-[12px] text-text-subtle">
              사진 {images.length}/{GALLERY_MAX}
            </span>
            {images.length + pending < GALLERY_MAX && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
              >
                <ImagePlus className="size-3.5" />
                사진 더 넣기
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept={IMAGE_ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = '';
                if (files.length) void add(files);
              }}
            />
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

/** 사진 위 작은 버튼 (늘 보임 — 휴대폰에서도 누를 수 있게) */
function TileButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-7 place-items-center rounded-full bg-bg/80 text-text shadow-sm backdrop-blur-md transition-colors hover:bg-bg [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}
