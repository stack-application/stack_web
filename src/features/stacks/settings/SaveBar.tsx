import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { CircleAlert, PencilLine } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { Swap } from '@/components/ui/Swap';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/**
 * 저장하지 않은 변경이 있으면 아래에서 떠오르는 저장 막대.
 * 여러 메뉴에서 바꾼 것을 한꺼번에 저장하거나 되돌린다.
 * nudge 가 바뀌면(저장 안 하고 나가려 할 때) 흔들리며 빨갛게 알림.
 */
export function SaveBar({
  show,
  labels,
  problem,
  saving,
  nudge,
  onSave,
  onReset,
  message,
  saveLabel = '저장',
}: {
  show: boolean;
  /** 바뀐 메뉴 이름들 */
  labels: string[];
  /** 저장할 수 없는 이유 (있으면 저장 막힘) */
  problem: string | null;
  saving: boolean;
  nudge: number;
  onSave: () => void;
  onReset: () => void;
  /** 평소 보조 문구 (없으면 바뀐 메뉴 이름만) */
  message?: string;
  saveLabel?: string;
}) {
  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.div
          key="savebar"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center px-3"
          style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
          initial={{ y: 96, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 96, opacity: 0 }}
          transition={spring.smooth}
        >
          <Bar labels={labels} problem={problem} saving={saving} nudge={nudge} onSave={onSave} onReset={onReset} message={message} saveLabel={saveLabel} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Bar({ labels, problem, saving, nudge, onSave, onReset, message: hint, saveLabel }: Omit<Parameters<typeof SaveBar>[0], 'show'>) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const nudged = nudge > 0;

  useEffect(() => {
    if (!nudge || !scope.current) return;
    void animate(scope.current, { x: [0, -10, 10, -7, 7, -3, 0] }, { duration: 0.45, ease: 'easeOut' });
  }, [nudge, animate, scope]);

  // Ctrl/⌘+S 로 저장
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!problem && !saving) onSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [problem, saving, onSave]);

  const message = problem ?? (nudged ? '저장하거나 되돌린 뒤에 나갈 수 있어요' : '저장하지 않은 변경 사항이 있어요');
  return (
    <div
      ref={scope}
      role="region"
      aria-label="저장하지 않은 변경 사항"
      className={cn(
        'pointer-events-auto flex w-full max-w-2xl items-center gap-3 rounded-2xl border bg-surface py-2.5 pr-2.5 pl-4 shadow-[0_16px_48px_rgb(0_0_0/0.35)] transition-colors duration-300',
        nudged || problem ? 'border-[color-mix(in_srgb,var(--c-danger)_55%,var(--c-border))]' : 'border-border-strong',
      )}
    >
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-lg transition-colors duration-300',
          nudged || problem ? 'bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] text-danger' : 'bg-accent-soft text-accent',
        )}
      >
        {nudged || problem ? <CircleAlert className="size-4" /> : <PencilLine className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <Swap id={message}>
          <p className={cn('truncate text-sm font-medium', (nudged || problem) && 'text-danger')}>{message}</p>
        </Swap>
        <p className="truncate text-xs text-text-subtle">{[labels.join(' · '), hint].filter(Boolean).join(' — ')}</p>
      </div>
      <Button variant="ghost" className="shrink-0" disabled={saving} onClick={onReset}>
        되돌리기
      </Button>
      <Button variant="primary" className="shrink-0" loading={saving} disabled={!!problem} onClick={onSave}>
        {saveLabel}
      </Button>
    </div>
  );
}
