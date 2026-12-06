import { Check, Link2, Share2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useRef, useState } from 'react';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/** 글 주소 (링크 미리보기가 붙는 주소 그대로) */
export const postUrl = (slug: string, postId: string) => `${window.location.origin}${import.meta.env.BASE_URL}s/${slug}/p/${postId}`;

/** 글 공유: 손가락 기기는 기기 공유 창, 아니면 링크 복사 (복사했으면 true) — 글 머리 '⋯' 메뉴에서도 씀 */
export async function sharePost(slug: string, postId: string, title: string) {
  const url = postUrl(slug, postId);
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title, url });
      return false;
    } catch (e) {
      // 공유 창을 닫은 것이면 그대로, 안 되면 복사로
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('글 링크를 복사했어요', 'success');
    return true;
  } catch {
    toast('복사하지 못했어요. 주소창의 주소를 복사해 주세요.', 'danger');
    return false;
  }
}

/**
 * 글 공유: 링크 복사 (복사되면 잠깐 체크). 손가락 기기에서 기기 공유 창이 있으면 그것으로 (거기서도 복사 · 메신저로 보내기).
 * - pill: 글 아래 좋아요 · 저장 옆 / icon: 글 머리
 */
export function ShareButton({ slug, postId, title, variant = 'icon' }: { slug: string; postId: string; title: string; variant?: 'pill' | 'icon' }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);

  const share = async () => {
    if (await sharePost(slug, postId, title)) {
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const icon = (
    <Swap id={copied ? 'done' : 'link'} inline className="grid">
      {copied ? <Check className={variant === 'pill' ? 'size-[18px]' : 'size-4'} /> : variant === 'pill' ? <Share2 className="size-[18px]" /> : <Link2 className="size-4" />}
    </Swap>
  );

  if (variant === 'pill')
    return (
      <motion.button
        type="button"
        aria-label="공유하기 (링크 복사)"
        onClick={() => void share()}
        whileTap={{ scale: 0.94 }}
        transition={spring.snappy}
        className={cn(
          'inline-flex h-11 items-center gap-2 rounded-full border px-5 text-[14px] font-medium transition-colors',
          copied ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border-strong text-text-muted hover:bg-surface-2 hover:text-text',
        )}
      >
        {icon}
        <Swap id={copied ? 'done' : 'share'} inline>
          <span>{copied ? '복사됨' : '공유'}</span>
        </Swap>
      </motion.button>
    );

  return (
    <Tooltip label={copied ? '복사했어요' : '링크 복사'} side="bottom">
      <button
        type="button"
        aria-label="글 링크 복사"
        onClick={() => void share()}
        className={cn('grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface-2', copied ? 'text-accent' : 'text-text-subtle hover:text-text')}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
