import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, CheckCheck, FileText, LogIn, MoreHorizontal, Settings, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { UserAvatar } from '@/components/UserAvatar';
import { Collapse } from '@/components/ui/Collapse';
import { IconButton } from '@/components/ui/IconButton';
import { LoadMore } from '@/components/ui/LoadMore';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useAuth, useUserId } from '@/features/auth/session';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { clearNotifications, deleteNotification, markRead, notificationHref, notificationText, useNotifications, useUnreadCount, type Notification } from './api';
import { NotificationSettingsDialog } from './NotificationSettings';
import { useIsSiteAdmin } from '@/features/reports/api';
import { pushSupport, usePushDevices } from './push';

const HIDE_PROMPT = 'stack:push-prompt-hidden';

/** 알림 (/notifications) */
export function NotificationsPage() {
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useNotifications();
  const isAdmin = !!useIsSiteAdmin().data;
  const unread = useUnreadCount().data ?? 0;
  const items = list.data?.pages.flat() ?? [];
  const [settings, setSettings] = useState<'closed' | 'settings' | 'consent'>('closed');
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);

  const state = !ready ? 'loading' : !uid ? 'guest' : list.data ? (items.length ? 'list' : 'empty') : list.isError ? 'error' : 'loading';

  const open = (n: Notification) => {
    if (!n.read) markRead(qc, uid!, [n.id]).catch(() => {});
    const href = notificationHref(n, isAdmin);
    if (href) navigate(href);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">알림</h1>
          <p className="mt-1.5 text-[15px] text-text-muted">내 글과 댓글, 가입 소식을 알려 드려요.</p>
        </div>
        {uid && (
          <div className="flex shrink-0 items-center gap-1 pt-1">
            <AnimatePresence initial={false}>
              {unread > 0 && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={spring.snappy}
                  onClick={() => markRead(qc, uid).catch((e: Error) => toast(e.message, 'danger'))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <CheckCheck className="size-4" />
                  모두 읽음
                </motion.button>
              )}
            </AnimatePresence>
            <Tooltip label="알림 설정" side="bottom">
              <IconButton aria-label="알림 설정" onClick={() => setSettings('settings')} className="size-8 text-text-muted">
                <Settings className="size-4" />
              </IconButton>
            </Tooltip>
            <IconButton ref={menuRef} aria-label="더 보기" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="size-8 text-text-muted">
              <MoreHorizontal className="size-4" />
            </IconButton>
            <Menu open={menu} onClose={() => setMenu(false)} anchor={menuRef} placement="bottom-end" label="알림 메뉴" width={200}>
              <MenuItem
                icon={<Trash2 className="size-4" />}
                danger
                disabled={!items.length}
                onSelect={() => {
                  setMenu(false);
                  clearNotifications(qc)
                    .then(() => toast('알림을 모두 지웠어요.'))
                    .catch((e: Error) => toast(e.message, 'danger'));
                }}
              >
                알림 모두 지우기
              </MenuItem>
            </Menu>
          </div>
        )}
      </div>

      {uid && <PushPrompt onTurnOn={() => setSettings('consent')} />}

      <div className="mt-5">
        <Swap id={state}>
          {state === 'loading' ? (
            <div className="flex flex-col gap-2" aria-busy>
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="h-[68px] animate-pulse rounded-xl bg-surface" />
              ))}
            </div>
          ) : state === 'guest' ? (
            <Empty icon={<LogIn className="size-4" />} title="로그인하고 알림을 받아 보세요" desc="내 글에 댓글이 달리면 여기에 알려 드려요.">
              <Link to="/login" className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent hover:bg-accent-hover">
                로그인
              </Link>
            </Empty>
          ) : state === 'error' ? (
            <Empty icon={<Bell className="size-4" />} title="알림을 불러오지 못했어요" desc="잠시 후 다시 시도해 주세요." />
          ) : state === 'empty' ? (
            <Empty icon={<Bell className="size-4" />} title="아직 알림이 없어요" desc="내 글에 댓글이 달리면 여기에 알려 드려요." />
          ) : (
            <>
              {/* 줄 안쪽 여백만큼 밖으로 → 사진 왼쪽 끝이 제목 · 위 안내와 같은 선 */}
              <ul className="-mx-3 flex flex-col gap-1">
                <AnimatePresence initial={false}>
                  {items.map((n) => (
                    <motion.li
                      key={n.id}
                      layout="position"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0, marginTop: -4 }}
                      transition={spring.smooth}
                      className="overflow-hidden"
                    >
                      <Row
                        n={n}
                        onOpen={() => open(n)}
                        onDelete={() => deleteNotification(qc, uid!, n).catch((e: Error) => toast(e.message, 'danger'))}
                      />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              {list.hasNextPage && <LoadMore onReach={() => !list.isFetchingNextPage && void list.fetchNextPage()} />}
            </>
          )}
        </Swap>
      </div>

      <NotificationSettingsDialog open={settings !== 'closed'} consentFirst={settings === 'consent'} onClose={() => setSettings('closed')} />
    </div>
  );
}

function Row({ n, onOpen, onDelete }: { n: Notification; onOpen: () => void; onDelete: () => void }) {
  // 댓글 계열: 상대가 쓴 말과 어느 글인지(아래 작은 줄 · 글 아이콘)를 나눠서 → 글 제목을 상대의 말로 헷갈리지 않게
  const said = n.kind === 'comment' || n.kind === 'reply' || n.kind === 'mention';
  return (
    <div
      className={cn(
        'group relative flex items-start rounded-xl transition-colors',
        n.read ? 'hover:bg-surface-2/60' : 'bg-accent-soft/40 hover:bg-accent-soft/70',
      )}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-3 text-left">
        <span className="relative shrink-0">
          {n.actor && n.kind !== 'join_approved' ? (
            <UserAvatar name={n.actor.name} url={n.actor.avatarUrl} className="size-9 text-[13px]" />
          ) : n.stack ? (
            <span className="block size-9 overflow-hidden rounded-xl text-[14px]">
              <StackAvatar name={n.stack.name} icon={n.stack.icon} />
            </span>
          ) : (
            <span className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-subtle">
              <Bell className="size-4" />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-[14px] leading-snug', n.read ? 'text-text-muted' : 'font-medium text-text')}>{notificationText(n)}</span>
          {said ? (
            <span className="mt-0.5 line-clamp-2 block text-[13px] text-text-muted">{n.excerpt || <span className="text-text-subtle">(사진)</span>}</span>
          ) : (
            n.excerpt && <span className="mt-0.5 line-clamp-2 block text-[13px] text-text-muted">{n.excerpt}</span>
          )}
          <span className="mt-1 flex items-center gap-1.5 text-[11px] text-text-subtle">
            {n.stack && (
              <>
                <span className="size-3.5 shrink-0 overflow-hidden rounded text-[8px]">
                  <StackAvatar name={n.stack.name} icon={n.stack.icon} />
                </span>
                <span className="max-w-[40%] shrink-0 truncate">{n.stack.name}</span>
                <span aria-hidden>·</span>
              </>
            )}
            {/* 어느 글인지 */}
            {n.postTitle && (
              <>
                <FileText className="size-3 shrink-0" aria-label="글" />
                <span className="min-w-0 truncate">{n.postTitle}</span>
                <span aria-hidden>·</span>
              </>
            )}
            <span className="shrink-0 tabular-nums">{formatPostDate(n.createdAt, 'relative')}</span>
          </span>
        </span>
      </button>
      {/* 오른쪽: 안 읽음 점 · 지우기 (휴대폰에서도 쓰도록 늘 보임) */}
      <span className="flex shrink-0 items-center gap-1 py-3 pr-2 pl-2">
        <AnimatePresence initial={false}>
          {!n.read && (
            <motion.span
              aria-label="안 읽음"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={spring.snappy}
              className="size-2 shrink-0 rounded-full bg-accent"
            />
          )}
        </AnimatePresence>
        <Tooltip label="알림 지우기" side="top">
          <button
            type="button"
            aria-label="알림 지우기"
            onClick={onDelete}
            className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        </Tooltip>
      </span>
    </div>
  );
}

/** 이 기기 알림을 아직 안 켰으면 위에 한 번 권함 (닫으면 이 기기에서는 다시 안 보임) */
function PushPrompt({ onTurnOn }: { onTurnOn: () => void }) {
  const devices = usePushDevices();
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_PROMPT) === '1');
  const show = pushSupport() === 'ok' && !hidden && !!devices.data && !devices.data.thisOn && Notification.permission !== 'denied';
  return (
    <AnimatePresence initial={false}>
      {show && (
        <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
          <div className="pt-5">
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                <BellRing className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">이 기기에서도 알림을 받아 보세요</p>
                <p className="text-[12px] text-text-subtle">Stack 을 닫아 두어도 댓글 · 답글이 오면 알려 드려요.</p>
              </div>
              <button
                type="button"
                onClick={onTurnOn}
                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-accent px-3 text-[13px] font-medium text-on-accent transition-colors hover:bg-accent-hover"
              >
                켜기
              </button>
              <Tooltip label="다시 보지 않기" side="top">
                <button
                  type="button"
                  aria-label="다시 보지 않기"
                  onClick={() => {
                    localStorage.setItem(HIDE_PROMPT, '1');
                    setHidden(true);
                  }}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <X className="size-3.5" />
                </button>
              </Tooltip>
            </div>
          </div>
        </Collapse>
      )}
    </AnimatePresence>
  );
}

function Empty({ icon, title, desc, children }: { icon: React.ReactNode; title: string; desc: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">{icon}</span>
      <p className="mt-3 text-[14px] font-medium">{title}</p>
      <p className="mt-1 text-[13px] text-text-subtle">{desc}</p>
      {children && <div className="mt-5 flex justify-center gap-2">{children}</div>}
    </div>
  );
}
