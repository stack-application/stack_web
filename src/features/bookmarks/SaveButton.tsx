import { useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { toggleSaved, useIsSaved } from './api';

/**
 * 글 저장 버튼.
 * - pill: 글 아래 좋아요 옆 (둥근 버튼 · '저장' / '저장됨')
 * - icon: 작은 아이콘 (글 머리 · 카드)
 * saved 를 주면 그 값으로 시작 (저장한 글 목록처럼 이미 아는 곳)
 */
export function SaveButton({ postId, variant = 'icon', saved: known }: { postId: string; variant?: 'pill' | 'icon'; saved?: boolean }) {
  const uid = useUserId();
  const qc = useQueryClient();
  const q = useIsSaved(known === undefined ? postId : undefined);
  const saved = known ?? q.data ?? false;
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (!uid) return toast('로그인하면 글을 저장할 수 있어요.');
    if (busy) return;
    setBusy(true);
    try {
      const now = await toggleSaved(qc, uid, postId, saved);
      toast(now ? '저장했어요. 사이드바 ‘저장한 글’에서 볼 수 있어요.' : '저장에서 뺐어요.');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const icon = (
    <motion.span className="grid" animate={{ scale: saved ? [1, 1.25, 1] : 1 }} transition={{ duration: 0.3 }}>
      <Bookmark className={cn(variant === 'pill' ? 'size-[18px]' : 'size-4', saved && 'fill-current')} />
    </motion.span>
  );

  if (variant === 'pill')
    return (
      <motion.button
        type="button"
        aria-label={saved ? '저장 취소' : '저장'}
        aria-pressed={saved}
        onClick={(e) => {
          e.stopPropagation();
          void toggle();
        }}
        whileTap={{ scale: 0.94 }}
        transition={spring.snappy}
        className={cn(
          'inline-flex h-11 items-center gap-2 rounded-full border px-5 text-[14px] font-medium transition-colors',
          saved ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border-strong text-text-muted hover:bg-surface-2 hover:text-text',
        )}
      >
        {icon}
        <Swap id={saved ? 'on' : 'off'} inline>
          <span>{saved ? '저장됨' : '저장'}</span>
        </Swap>
      </motion.button>
    );

  return (
    <Tooltip label={saved ? '저장 취소' : '나중에 보게 저장'} side="bottom">
      <button
        type="button"
        aria-label={saved ? '저장 취소' : '저장'}
        aria-pressed={saved}
        onClick={(e) => {
          e.stopPropagation();
          void toggle();
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className={cn(
          'grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface-2',
          saved ? 'text-accent' : 'text-text-subtle hover:text-text',
        )}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
