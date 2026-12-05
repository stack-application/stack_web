import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { removeFriend } from './api';

/** 친구 삭제 확인: 삭제하면 서로 친구 목록에서 빠짐 (메시지 대화는 그대로) */
export function RemoveFriendDialog({ open, onClose, person }: { open: boolean; onClose: () => void; person: { id: string; name: string } }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await removeFriend(qc, person.id);
      toast(`${person.name}님을 친구에서 삭제했어요`, 'success');
      onClose();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={`${person.name}님을 친구에서 삭제할까요?`}
      description="서로의 친구 목록에서 빠져요. 주고받은 메시지는 그대로 남고, 다시 친구 요청을 보낼 수 있어요."
    >
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy} data-autofocus>
          취소
        </Button>
        <Button variant="danger" loading={busy} onClick={() => void remove()}>
          친구 삭제
        </Button>
      </div>
    </Dialog>
  );
}
