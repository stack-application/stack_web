import { ImagePlus, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState } from 'react';
import { ImageCropDialog, type CropResult } from '@/components/image/ImageCropDialog';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { Button } from '@/components/ui/Button';
import { Swap } from '@/components/ui/Swap';
import { Collapse } from '@/components/ui/Collapse';
import { toast } from '@/components/ui/Toaster';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { BANNER_MAX_BYTES } from '../api';
import type { Banner } from './useBasicDraft';

/** 배너 비율 (가로 ÷ 세로) — 사이드바 머리 · 탐색 카드에서 같은 비율로 */
export const BANNER_ASPECT = 3;

/**
 * 기본 정보의 배너 칸: 누르거나 끌어다 놓아 올림.
 * 사진은 3:1 로 잘라 올리고, GIF 는 움직임을 살리려 자르지 않고 그대로 (보일 때 가운데 기준으로 채움)
 */
export function BannerField({ banner, onChange }: { banner: Banner; onChange: (b: Banner) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const url = banner.kind === 'none' ? null : banner.url;

  const take = (f: File) => {
    if (f.type === 'image/gif') {
      if (f.size > BANNER_MAX_BYTES) return toast('GIF 배너는 8MB 까지 올릴 수 있어요.', 'danger');
      return onChange({ kind: 'new', blob: f, type: 'image/gif', url: URL.createObjectURL(f) });
    }
    setFile(f);
  };

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">
          배너 <span className="font-normal text-text-subtle">(선택)</span>
        </span>
        <span className="text-xs text-text-subtle">가로 3:1 · GIF 는 그대로 올라가요</span>
      </div>
      <motion.button
        type="button"
        aria-label={url ? '배너 바꾸기' : '배너 올리기'}
        onClick={() => fileRef.current?.click()}
        whileTap={{ scale: 0.985 }}
        transition={spring.snappy}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) take(f);
        }}
        className={cn(
          'relative block w-full overflow-hidden rounded-xl bg-surface-2 ring-2 ring-offset-2 ring-offset-surface transition-shadow duration-200',
          dragOver ? 'ring-accent' : 'ring-transparent',
          !url && 'border border-dashed border-border-strong',
        )}
        style={{ aspectRatio: `${BANNER_ASPECT} / 1` }}
      >
        <Swap id={url ?? 'none'} className="absolute inset-0">
          {url ? (
            <img src={url} alt="" draggable={false} className="size-full object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-text-subtle">
              <span className="flex flex-col items-center gap-1.5">
                <ImagePlus className="size-5" />
                <span className="text-[13px]">눌러서 올리거나 사진을 끌어다 놓으세요</span>
              </span>
            </span>
          )}
        </Swap>
      </motion.button>
      {/* 버튼 줄은 배너가 있을 때만 (없으면 빈 칸을 눌러 올림 — 버튼 하나만 덩그러니 남지 않게) */}
      <AnimatePresence initial={false}>
        {url && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <div className="flex gap-1.5 pt-2">
              <Button className="h-8 px-2.5 text-xs" icon={<ImagePlus className="size-3.5" />} onClick={() => fileRef.current?.click()}>
                바꾸기
              </Button>
              <Button className="h-8 px-2.5 text-xs" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => onChange({ kind: 'none' })}>
                지우기
              </Button>
            </div>
          </Collapse>
        )}
      </AnimatePresence>

      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) take(f);
          e.target.value = '';
        }}
      />
      <ImageCropDialog
        open={!!file}
        file={file}
        onClose={() => setFile(null)}
        onApply={async (r: CropResult) => {
          onChange({ kind: 'new', blob: r.blob, type: r.type, url: URL.createObjectURL(r.blob) });
          setFile(null);
        }}
        options={{ title: 'Stack 배너', shape: 'rect', aspect: BANNER_ASPECT, outputWidth: 1500, quality: 0.86 }}
      />
    </div>
  );
}
