import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { requestAccountDeletion } from './api';
import { meKey, type MyProfile } from './useMe';

const CONFIRM_WORD = '탈퇴';

export function DeleteAccountDialog({ open, onClose, me }: { open: boolean; onClose: () => void; me: MyProfile }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);

  const close = () => {
    if (pending) return;
    setText('');
    onClose();
  };

  const submit = async () => {
    setPending(true);
    try {
      const at = await requestAccountDeletion();
      // 실시간 이벤트를 기다리지 않고 바로 반영 → 탈퇴 대기 화면으로 전환
      qc.setQueryData<MyProfile>(meKey(me.id), (p) => (p ? { ...p, deletionScheduledFor: at } : p));
      setText('');
      onClose();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissable={!pending}
      title="정말 탈퇴할까요?"
      description={
        <>
          탈퇴를 요청하면 계정이 바로 비활성화되어 다른 사람에게 보이지 않아요.
          <strong className="font-semibold text-text"> 3일 뒤</strong> 프로필과 활동 기록이 모두 완전히 삭제되며, 그 전에 다시 로그인하면 복구할 수 있어요.
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text === CONFIRM_WORD && !pending) void submit();
        }}
      >
        <label className="block text-sm text-text-muted">
          확인을 위해 <strong className="font-semibold text-text">{CONFIRM_WORD}</strong> 를 입력해 주세요.
          <input
            data-autofocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="mt-2 h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[15px] text-text outline-none transition-colors placeholder:text-text-subtle focus:border-danger"
            placeholder={CONFIRM_WORD}
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={pending}>
            취소
          </Button>
          <Button variant="danger" type="submit" loading={pending} disabled={text !== CONFIRM_WORD}>
            탈퇴 요청
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
