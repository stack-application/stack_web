import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { REASONS, reportContent, type ReportReason, type ReportTarget } from './api';

const WHAT: Record<ReportTarget, string> = { post: '글', comment: '댓글', stack: 'Stack', user: '사람', message: '메시지' };

/** 신고하기: 사유 고르기 · 자세한 내용(선택) → 처리할 운영진에게 전달 (신고한 사람은 밝히지 않음) */
export function ReportDialog({ open, onClose, type, target }: { open: boolean; onClose: () => void; type: ReportTarget; target: string }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (busy) return;
    onClose();
    setReason(null);
    setDetail('');
  };
  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true);
    try {
      await reportContent(type, target, reason, detail);
      toast('신고했어요. 운영진이 확인할게요.', 'success');
      onClose();
      setReason(null);
      setDetail('');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={`${WHAT[type]} 신고`}
      description={type === 'post' || type === 'comment' ? 'Stack 운영진과 사이트 운영자가 확인해요. 신고한 사람은 밝혀지지 않아요.' : '사이트 운영자가 확인해요. 신고한 사람은 밝혀지지 않아요.'}
    >
      <div className="flex flex-col gap-4">
        <div role="radiogroup" aria-label="신고 사유" className="grid gap-1.5 sm:grid-cols-2">
          {REASONS.map((r) => {
            const on = reason === r.value;
            return (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setReason(r.value)}
                className={cn(
                  'relative flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors',
                  on ? 'border-accent bg-accent-soft/50' : 'border-border hover:border-border-strong hover:bg-surface-2/50',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition-colors',
                    on ? 'border-accent bg-accent text-on-accent' : 'border-border-strong',
                  )}
                >
                  {on && (
                    <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={spring.snappy}>
                      <Check className="size-3" strokeWidth={3} />
                    </motion.span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">{r.label}</span>
                  <span className="block text-[11px] text-text-subtle">{r.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between text-[13px] text-text-muted">
            자세한 내용 {reason === 'other' ? '' : '(선택)'}
            <span className="text-[11px] text-text-subtle tabular-nums">{detail.length}/1000</span>
          </span>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value.slice(0, 1000))}
            rows={3}
            placeholder={reason === 'copyright' ? '원본이 있는 곳, 권리자임을 알 수 있는 내용을 적어 주세요.' : '운영진이 알아야 할 내용을 적어 주세요.'}
            className="resize-none rounded-lg border border-border-strong bg-bg px-3 py-2 text-[14px] leading-relaxed outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={busy}>
            취소
          </Button>
          <Button variant="danger" loading={busy} disabled={!reason || (reason === 'other' && !detail.trim())} onClick={() => void submit()}>
            신고하기
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
