import { create } from 'zustand';
import type { Notification } from './api';

/** 사이트를 보고 있을 때 위에 잠깐 뜨는 알림 (최근 것이 위, 최대 3개) */
export const useInAppNotices = create<{
  items: Notification[];
  push: (n: Notification) => void;
  remove: (id: string) => void;
}>()((set) => ({
  items: [],
  push: (n) =>
    set((s) => ({
      // 같은 사람의 메시지는 하나로 갈아 끼움
      items: [n, ...s.items.filter((x) => x.id !== n.id && !(n.kind === 'message' && x.kind === 'message' && x.actor?.handle === n.actor?.handle))].slice(0, 3),
    })),
  remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}));
