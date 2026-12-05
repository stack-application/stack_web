import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Clock3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toaster';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { cancelStackDeletion } from './api';
import type { StackSummary } from './types';

/** 남은 시간 (1초마다) */
export function useCountdown(deadline: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [deadline]);
  const left = deadline ? Math.max(0, new Date(deadline).getTime() - now) : 0;
  const s = Math.floor(left / 1000);
  return { left, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

export const deletionDate = (at: string) => new Date(at).toLocaleString('ko-KR', { dateStyle: 'long', timeStyle: 'short' });

/** "2일 23시간 59분" 처럼 굴러가는 남은 시간 */
export function TimeLeft({ deadline, className }: { deadline: string; className?: string }) {
  const t = useCountdown(deadline);
  const parts = [
    { v: t.days, unit: '일', show: t.days > 0 },
    { v: t.hours, unit: '시간', show: t.days > 0 || t.hours > 0 },
    { v: t.minutes, unit: '분', show: true },
    { v: t.seconds, unit: '초', show: t.days === 0 },
  ].filter((p) => p.show);
  return (
    <span className={cn('inline-flex items-baseline gap-1 tabular-nums', className)} role="timer">
      {parts.map((p) => (
        <span key={p.unit}>
          <AnimatedNumber value={p.v} />
          {p.unit}
        </span>
      ))}
    </span>
  );
}

/** 삭제 취소 (소유자) */
export function CancelDeletionButton({ stack, className }: { stack: StackSummary; className?: string }) {
  const qc = useQueryClient();
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="primary"
      className={className}
      loading={pending}
      onClick={async () => {
        setPending(true);
        try {
          await cancelStackDeletion(stack.slug);
          await qc.invalidateQueries({ queryKey: ['stacks'] });
          toast(`‘${stack.name}’ 삭제를 취소했어요`, 'success');
        } catch (e) {
          toast((e as Error).message, 'danger');
        } finally {
          setPending(false);
        }
      }}
    >
      삭제 취소
    </Button>
  );
}

/** 설정 화면 위쪽: 삭제 예정 안내 + (소유자) 취소 */
export function DeletionNotice({ stack, isOwner }: { stack: StackSummary; isOwner: boolean }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring.smooth}
      className="flex flex-col gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--c-danger)_35%,var(--c-border))] bg-[color-mix(in_srgb,var(--c-danger)_6%,var(--c-surface))] p-5 sm:flex-row sm:items-center"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] text-danger">
        <Clock3 className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold">
          <TimeLeft deadline={stack.deletionScheduledFor!} /> 뒤 완전히 삭제돼요
        </h2>
        <p className="mt-0.5 text-sm text-text-muted">
          {deletionDate(stack.deletionScheduledFor!)} 삭제 예정 · {isOwner ? '그 전에 취소하면 모든 것이 그대로 돌아와요.' : '소유자만 취소할 수 있어요.'}
        </p>
      </div>
      {isOwner && <CancelDeletionButton stack={stack} className="shrink-0" />}
    </motion.section>
  );
}
