import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { useClasses } from './api';
import { useMyPromotionProgress, usePromotionRules, type PromotionProgress, type PromotionRule } from './promotions';

const DAY = 86_400_000;

/** 이 Stack 의 등업 조건과 내가 어디까지 왔는지 (멤버용, Stack 사이드바 '⋯' → 등업 조건) */
export function PromotionProgressDialog({ stackId, open, onClose }: { stackId: string; open: boolean; onClose: () => void }) {
  const rules = usePromotionRules(stackId).data ?? [];
  const classes = useClasses(stackId).data ?? [];
  const progress = useMyPromotionProgress(stackId, open);
  // 낮은 클래스부터 (등업 순서)
  const steps = rules
    .map((r) => ({ rule: r, cls: classes.find((c) => c.id === r.classId) }))
    .filter((s): s is { rule: PromotionRule; cls: NonNullable<typeof s.cls> } => !!s.cls)
    .sort((a, b) => a.cls.position - b.cls.position);

  return (
    <Dialog open={open} onClose={onClose} title="등업 조건" description="조건을 모두 채우면 클래스가 저절로 올라가요. 방문은 하루에 한 번만 세요.">
      <Swap id={progress.data ? 'ready' : progress.isError ? 'error' : 'loading'}>
        {progress.data ? (
          <ol className="flex flex-col gap-2">
            {steps.map((s, i) => (
              <Step key={s.rule.classId} index={i} rule={s.rule} name={s.cls.name} color={s.cls.color} me={progress.data!} />
            ))}
          </ol>
        ) : progress.isError ? (
          <p className="py-6 text-center text-sm text-text-muted">등업 진행을 불러오지 못했어요.</p>
        ) : (
          <div className="grid place-items-center py-10">
            <Spinner className="size-6 text-text-subtle" />
          </div>
        )}
      </Swap>
      <div className="mt-5 flex justify-end">
        <Button variant="ghost" onClick={onClose}>
          닫기
        </Button>
      </div>
    </Dialog>
  );
}

function Step({ index, rule, name, color, me }: { index: number; rule: PromotionRule; name: string; color: string; me: PromotionProgress }) {
  const done = me.done.includes(rule.classId);
  const days = Math.max(0, Math.floor((Date.now() - new Date(me.joinedAt).getTime()) / DAY));
  const items = [
    { label: '가입한 지', unit: '일', need: rule.minDays, have: days },
    { label: '방문한 날', unit: '일', need: rule.minVisits, have: me.visits },
    { label: '쓴 글', unit: '개', need: rule.minPosts, have: me.posts },
    { label: '쓴 댓글', unit: '개', need: rule.minComments, have: me.comments },
  ].filter((x) => x.need > 0);

  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring.smooth, delay: 0.04 * index }}
      className={cn('rounded-xl border px-3.5 py-3', done ? 'border-border bg-bg/40' : 'border-border-strong bg-bg')}
    >
      <div className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold" style={{ color }}>
          {name}
        </span>
        {done ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--c-success)_14%,transparent)] px-2 py-0.5 text-[11.5px] font-medium text-success">
            <Check className="size-3" />
            받았어요
          </span>
        ) : items.length === 0 ? (
          <span className="text-[12px] text-text-subtle">가입하면 바로</span>
        ) : null}
      </div>
      {!done && items.length > 0 && (
        <ul className="mt-2.5 flex flex-col gap-2">
          {items.map((x) => {
            const ratio = Math.min(1, x.have / x.need);
            const met = x.have >= x.need;
            return (
              <li key={x.label} className="flex items-center gap-3 text-[12.5px]">
                <span className="w-16 shrink-0 text-text-muted">{x.label}</span>
                <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <motion.span
                    className={cn('absolute inset-y-0 left-0 rounded-full', met ? 'bg-success' : 'bg-accent')}
                    initial={{ width: 0 }}
                    animate={{ width: `${ratio * 100}%` }}
                    transition={{ ...spring.smooth, delay: 0.1 + 0.04 * index }}
                  />
                </span>
                <span className={cn('w-20 shrink-0 text-right tabular-nums', met ? 'text-success' : 'text-text-muted')}>
                  {Math.min(x.have, x.need)} / {x.need}
                  {x.unit}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </motion.li>
  );
}
