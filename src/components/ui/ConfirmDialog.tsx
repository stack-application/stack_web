import { useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { toast } from './Toaster';

/**
 * 한 번 더 묻기: 차단 · 차단 풀기 · 대화 지우기 · 친구 삭제처럼 되돌리기 번거로운 동작 앞에.
 * 실수로 누르지 않게 '취소'에 먼저 커서. 실패하면 알림으로 이유를 보여 주고 창은 그대로.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  danger = true,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** 끝나면 창이 닫힘 */
  onConfirm: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title={title} description={description}>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy} data-autofocus>
          취소
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={() => void run()}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

/** 물어볼 내용 하나 (상태로 들고 있다가 AskDialog 에 넘김) */
export interface ConfirmAsk {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  run: () => Promise<unknown>;
}

/** ask 가 있으면 열림. 닫히는 동안에도 내용이 비지 않게 마지막 것을 기억 */
export function AskDialog({ ask, onClose }: { ask: ConfirmAsk | null; onClose: () => void }) {
  const last = useRef(ask);
  if (ask) last.current = ask;
  const a = last.current;
  return (
    <ConfirmDialog
      open={!!ask}
      onClose={onClose}
      title={a?.title ?? ''}
      description={a?.description}
      confirmLabel={a?.confirmLabel ?? '확인'}
      danger={a?.danger ?? true}
      onConfirm={() => a?.run() ?? Promise.resolve()}
    />
  );
}
