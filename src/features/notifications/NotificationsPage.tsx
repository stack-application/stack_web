import { useQueryClient } from '@tanstack/react-query';
import { AtSign, Bell, HandHeart, BellRing, CheckCheck, ChevronsUp, FileText, Flag, Heart, LogIn, Megaphone, MessageSquare, MoreHorizontal, Settings, Trash2, UserPlus, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useId, useRef, useState, type ReactNode } from 'react';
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
import { clearNotifications, deleteNotification, markRead, notificationHref, notificationText, useNotifications, useUnreadCount, type Notification, type NotificationFilter, type NotificationKind } from './api';
import { useMyStacks } from '@/features/stacks/queries';
import { NotificationSettingsDialog } from './NotificationSettings';
import { useIsSiteAdmin } from '@/features/reports/api';
import { pushSupport, usePushDevices } from './push';
import { usePageTitle } from '@/hooks/usePageTitle';

const HIDE_PROMPT = 'stack:push-prompt-hidden';

/** 알림 (/notifications) */
export function NotificationsPage() {
  usePageTitle('알림');
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const list = useNotifications(filter);
  // 신고 거르기는 신고를 받는 사람(사이트 운영자 · Stack 운영진)에게만
  const manages = (useMyStacks().data ?? []).some((s) => s.role === 'owner' || s.role === 'admin');
  const isAdmin = !!useIsSiteAdmin().data;
  const filters = FILTERS.filter((f) => f.id !== 'report' || isAdmin || manages);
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
    <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">알림</h1>
          <p className="mt-1.5 text-[15px] text-text-muted">댓글 · 좋아요 · 공지 · 가입 소식을 알려 드려요.</p>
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
      {uid && <FilterTabs filters={filters} value={filter} onChange={setFilter} unread={unread} />}

      <div className="mt-5">
        <Swap id={`${state}:${filter}`}>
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
            filter === 'all' ? (
              <Intro onTurnOn={() => setSettings('consent')} />
            ) : (
              <Empty icon={FILTERS.find((f) => f.id === filter)!.icon} title={FILTERS.find((f) => f.id === filter)!.empty} desc="새 알림이 오면 여기에 보여요." />
            )
          ) : (
            <>
              {/* 줄 안쪽 여백만큼 밖으로 → 사진 왼쪽 끝이 제목 · 위 안내와 같은 선 */}
              <ul className="-mx-3 flex flex-col gap-1">
                <AnimatePresence initial={false}>
                  {items.flatMap((n, i) => {
                    const g = dayGroup(n.createdAt);
                    const head =
                      i === 0 || dayGroup(items[i - 1]!.createdAt) !== g ? (
                        <motion.li
                          key={`g:${g}`}
                          layout="position"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={spring.smooth}
                          className={cn('px-3 pb-1 text-[12px] font-semibold text-text-subtle', i > 0 && 'pt-4')}
                        >
                          {g}
                        </motion.li>
                      ) : null;
                    return [head, (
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
                    )];
                  })}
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
  const said = n.kind === 'comment' || n.kind === 'reply' || n.kind === 'mention' || n.kind === 'tagged';
  return (
    <div
      className={cn(
        'group relative flex items-start rounded-xl transition-colors',
        n.read ? 'hover:bg-surface-2/60' : 'bg-accent-soft/40 hover:bg-accent-soft/70',
      )}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-3 text-left">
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
          <span className={cn('block text-[14px] leading-snug', n.read ? 'text-text-muted' : 'font-medium text-text')}>{notificationText(n)}</span>
          {said ? (
            <span className="mt-0.5 line-clamp-2 block text-[13px] text-text-muted">{n.excerpt || <span className="text-text-subtle">(사진)</span>}</span>
          ) : (
            // 등업: 클래스 이름은 위 문장에 이미 있음
            n.excerpt && n.kind !== 'promoted' && <span className="mt-0.5 line-clamp-2 block text-[13px] text-text-muted">{n.excerpt}</span>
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
                <p className="text-[12px] text-text-subtle">Stack 을 닫아 두어도 댓글 · 좋아요 · 공지가 오면 알려 드려요.</p>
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

/** 거르기 */
const FILTERS: { id: NotificationFilter; label: string; icon: ReactNode; empty: string }[] = [
  { id: 'all', label: '전체', icon: <Bell className="size-4" />, empty: '아직 알림이 없어요' },
  { id: 'unread', label: '안 읽음', icon: <CheckCheck className="size-4" />, empty: '안 읽은 알림이 없어요' },
  { id: 'comment', label: '댓글', icon: <MessageSquare className="size-4" />, empty: '댓글 알림이 없어요' },
  { id: 'like', label: '좋아요', icon: <Heart className="size-4" />, empty: '좋아요 알림이 없어요' },
  { id: 'notice', label: '공지', icon: <Megaphone className="size-4" />, empty: '공지 알림이 없어요' },
  { id: 'join', label: '가입', icon: <UserPlus className="size-4" />, empty: '가입 알림이 없어요' },
  { id: 'friend', label: '친구', icon: <Users className="size-4" />, empty: '친구 알림이 없어요' },
  { id: 'report', label: '신고', icon: <Flag className="size-4" />, empty: '신고 알림이 없어요' },
];

function FilterTabs({ filters, value, onChange, unread }: { filters: typeof FILTERS; value: NotificationFilter; onChange: (f: NotificationFilter) => void; unread: number }) {
  const id = useId();
  return (
    <div role="tablist" aria-label="알림 거르기" className="no-scrollbar -mx-5 mt-5 flex gap-1.5 overflow-x-auto px-5 pb-0.5 lg:-mx-1 lg:px-1">
      {filters.map((f) => {
        const on = f.id === value;
        return (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(f.id)}
            className={cn(
              'relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
              on ? 'border-transparent text-text' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
            )}
          >
            {on && <motion.span layoutId={`${id}-filter`} transition={spring.snappy} className="absolute inset-0 z-0 rounded-full border border-border-strong bg-surface-2" />}
            <span className="relative z-[1]">{f.label}</span>
            {f.id === 'unread' && unread > 0 && (
              <span className="relative z-[1] rounded-full bg-accent px-1.5 text-[11px] leading-[18px] font-semibold text-on-accent tabular-nums">{unread > 99 ? '99+' : unread}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** 사진 오른쪽 아래 작은 종류 표시 */
const KIND_BADGE: Record<NotificationKind, { icon: ReactNode; className: string }> = {
  comment: { icon: <MessageSquare className="size-2.5" />, className: 'bg-accent text-on-accent' },
  reply: { icon: <MessageSquare className="size-2.5" />, className: 'bg-accent text-on-accent' },
  mention: { icon: <MessageSquare className="size-2.5" />, className: 'bg-accent text-on-accent' },
  tagged: { icon: <AtSign className="size-2.5" />, className: 'bg-accent text-on-accent' },
  post_like: { icon: <Heart className="size-2.5 fill-current" />, className: 'bg-danger text-bg' },
  notice: { icon: <Megaphone className="size-2.5" />, className: 'bg-warning text-bg' },
  join_request: { icon: <UserPlus className="size-2.5" />, className: 'bg-success text-bg' },
  join_approved: { icon: <UserPlus className="size-2.5" />, className: 'bg-success text-bg' },
  welcome: { icon: <HandHeart className="size-2.5" />, className: 'bg-success text-bg' },
  promoted: { icon: <ChevronsUp className="size-2.5" />, className: 'bg-success text-bg' },
  report: { icon: <Flag className="size-2.5" />, className: 'bg-danger text-bg' },
  friend_request: { icon: <Users className="size-2.5" />, className: 'bg-accent text-on-accent' },
  friend_accepted: { icon: <Users className="size-2.5" />, className: 'bg-success text-bg' },
  message: { icon: <MessageSquare className="size-2.5" />, className: 'bg-accent text-on-accent' },
};
export function KindBadge({ kind }: { kind: NotificationKind }) {
  const b = KIND_BADGE[kind];
  return <span className={cn('absolute -right-1 -bottom-1 grid size-[18px] place-items-center rounded-full ring-2 ring-bg', b.className)}>{b.icon}</span>;
}

/** 날짜 묶음: 오늘 · 어제 · 이번 주(7일 안) · 이전 */
function dayGroup(iso: string) {
  const d = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const t = d.getTime();
  if (t >= start.getTime()) return '오늘';
  if (t >= start.getTime() - 86_400_000) return '어제';
  if (t >= start.getTime() - 6 * 86_400_000) return '이번 주';
  return '이전';
}

/** 알림이 하나도 없을 때: 어떤 알림이 오는지 · 기기 알림 켜기 */
function Intro({ onTurnOn }: { onTurnOn: () => void }) {
  const devices = usePushDevices();
  const canPush = pushSupport() === 'ok' && !!devices.data && !devices.data.thisOn;
  const kinds: { icon: ReactNode; className: string; title: string; desc: string }[] = [
    { icon: <MessageSquare className="size-4" />, className: 'bg-accent-soft text-accent', title: '댓글 · 답글', desc: '내 글과 댓글에 누군가 답하면' },
    { icon: <Heart className="size-4" />, className: 'bg-surface-2 text-danger', title: '좋아요', desc: '내 글을 좋아하면 (여러 명이면 한 번에)' },
    { icon: <Megaphone className="size-4" />, className: 'bg-surface-2 text-warning', title: '새 공지', desc: '가입한 Stack 에 공지가 올라오면' },
    { icon: <UserPlus className="size-4" />, className: 'bg-surface-2 text-success', title: '가입', desc: '가입 신청이 오거나 승인되면' },
  ];
  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
          <Bell className="size-4" />
        </span>
        <div>
          <p className="text-[15px] font-semibold">아직 알림이 없어요</p>
          <p className="text-[13px] text-text-subtle">이런 일이 생기면 여기에 알려 드려요.</p>
        </div>
      </div>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {kinds.map((k) => (
          <li key={k.title} className="flex items-center gap-3 rounded-xl bg-bg/60 p-3">
            <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', k.className)}>{k.icon}</span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium">{k.title}</p>
              <p className="truncate text-[12px] text-text-subtle">{k.desc}</p>
            </div>
          </li>
        ))}
      </ul>
      {canPush && (
        <button
          type="button"
          onClick={onTurnOn}
          className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors hover:bg-accent-hover"
        >
          <BellRing className="size-4" />
          이 기기에서도 알림 받기
        </button>
      )}
    </div>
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
