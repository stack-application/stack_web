import type { useQueryClient } from '@tanstack/react-query';
import type { ConfirmAsk } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toaster';
import { setBlocked } from '@/features/messages/api';
import { removeFriend, respondFriend } from './api';

/**
 * 한 번 더 묻는 동작들 (친구 · 차단). 프로필 · 친구 화면 · 메시지 화면이 같은 문구로 씀
 */
type QC = ReturnType<typeof useQueryClient>;
type Who = { id: string; name: string };

export const askRemoveFriend = (qc: QC, p: Who): ConfirmAsk => ({
  title: `${p.name}님을 친구에서 삭제할까요?`,
  description: '서로의 친구 목록에서 빠져요. 주고받은 메시지는 그대로 남고, 다시 친구 요청을 보낼 수 있어요.',
  confirmLabel: '친구 삭제',
  run: async () => {
    await removeFriend(qc, p.id);
    toast(`${p.name}님을 친구에서 삭제했어요`, 'success');
  },
});

export const askCancelRequest = (qc: QC, p: Who): ConfirmAsk => ({
  title: '친구 요청을 취소할까요?',
  description: `${p.name}님에게 보낸 요청이 사라져요. 나중에 다시 보낼 수 있어요.`,
  confirmLabel: '요청 취소',
  run: async () => {
    await removeFriend(qc, p.id);
    toast('친구 요청을 취소했어요', 'success');
  },
});

export const askRejectRequest = (qc: QC, p: Who): ConfirmAsk => ({
  title: `${p.name}님의 친구 요청을 거절할까요?`,
  description: '받은 요청이 사라져요. 나중에 내가 먼저 친구 요청을 보낼 수 있어요.',
  confirmLabel: '거절',
  run: async () => {
    await respondFriend(qc, p.id, false);
    toast('친구 요청을 거절했어요', 'success');
  },
});

export const askBlock = (qc: QC, p: Who, blocked: boolean): ConfirmAsk =>
  blocked
    ? {
        title: `${p.name}님의 차단을 풀까요?`,
        description: '다시 서로 메시지와 친구 요청을 보낼 수 있어요. 차단할 때 끊어진 친구 관계는 돌아오지 않아요.',
        confirmLabel: '차단 풀기',
        danger: false,
        run: async () => {
          await setBlocked(qc, p.id, false);
          toast('차단을 풀었어요', 'success');
        },
      }
    : {
        title: `${p.name}님을 차단할까요?`,
        description: '서로 메시지와 친구 요청을 보낼 수 없고, 친구였다면 친구에서도 빠져요. 차단은 언제든 풀 수 있어요.',
        confirmLabel: '차단하기',
        run: async () => {
          await setBlocked(qc, p.id, true);
          toast('차단했어요', 'success');
        },
      };
