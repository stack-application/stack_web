import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { UserAvatar } from '@/components/UserAvatar';
import { Layer } from '@/components/ui/Layer';
import { useUserId } from '@/features/auth/session';
import { useIsSiteAdmin } from '@/features/reports/api';
import { spring } from '@/lib/motion';
import { markRead, notificationHref, notificationText, type Notification } from './api';
import { useInAppNotices } from './inapp';
import { KindBadge } from './NotificationsPage';

/** 한 장이 떠 있는 시간 (누르고 있거나 마우스를 올리면 멈춤) */
const SHOW_MS = 5000;

/**
 * 사이트를 보고 있을 때 새 알림이 오면 화면 위에 잠깐 (알림 목록과 같은 문구).
 * 누르면 그곳으로, X · 위로 밀기 · 몇 초 뒤 저절로 사라짐. 띄울지는 api.ts 의 announce 가 정함
 */
export function InAppNotices() {
  const items = useInAppNotices((s) => s.items);
  return (
    <Layer>
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[105] flex flex-col items-center gap-2 px-3"
        style={{ paddingTop: 'calc(env(safe-area-inset-top) + 10px)' }}
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {items.map((n) => (
            <Card key={n.id} n={n} />
          ))}
        </AnimatePresence>
      </div>
    </Layer>
  );
}

function Card({ n }: { n: Notification }) {
  const remove = useInAppNotices((s) => s.remove);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const uid = useUserId();
  const admin = useIsSiteAdmin().data ?? false;
  const timer = useRef(0);
  const said = n.kind === 'comment' || n.kind === 'reply' || n.kind === 'mention' || n.kind === 'tagged' || n.kind === 'message';
  const line = said ? n.excerpt || '(사진)' : n.kind === 'promoted' ? (n.stack?.name ?? '') : n.excerpt || n.postTitle || n.stack?.name || '';

  const close = () => remove(n.id);
  const start = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(close, SHOW_MS);
  };
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => {
    start();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = () => {
    close();
    if (uid && n.kind !== 'message') markRead(qc, uid, [n.id]).catch(() => {});
    const href = notificationHref(n, admin);
    if (href) navigate(href);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -16, scale: 0.97, transition: { duration: 0.18 } }}
      transition={spring.smooth}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.6, bottom: 0.08 }}
      onDragStart={stop}
      onDragEnd={(_, info) => (info.offset.y < -24 || info.velocity.y < -300 ? close() : start())}
      onPointerEnter={stop}
      onPointerLeave={start}
      className="pointer-events-auto flex w-full max-w-sm items-start gap-1 rounded-2xl border border-border-strong bg-surface/95 shadow-[0_12px_36px_rgb(0_0_0/0.28)] backdrop-blur-md"
    >
      <button type="button" onClick={open} className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-3 text-left">
        <span className="relative shrink-0">
          {n.actor && n.kind !== 'join_approved' && n.kind !== 'notice' ? (
            <UserAvatar userId={n.actor.id} name={n.actor.name} url={n.actor.avatarUrl} className="size-9 text-[13px]" />
          ) : n.stack ? (
            <span className="block size-9 overflow-hidden rounded-xl text-[14px]">
              <StackAvatar name={n.stack.name} icon={n.stack.icon} />
            </span>
          ) : (
            <span className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-subtle">
              <Bell className="size-4" />
            </span>
          )}
          <KindBadge kind={n.kind} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] leading-snug font-medium text-text">{notificationText(n)}</span>
          {line && <span className="mt-0.5 line-clamp-1 block text-[12.5px] text-text-muted">{line}</span>}
        </span>
      </button>
      <button
        type="button"
        aria-label="알림 닫기"
        onClick={close}
        className="m-1.5 grid size-7 shrink-0 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
      >
        <X className="size-3.5" />
      </button>
    </motion.div>
  );
}
