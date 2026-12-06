import { motion } from 'motion/react';
import { Bell, Compass, Layers, Newspaper, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Pop, Swap } from '@/components/ui/Swap';
import { UserAvatar } from '@/components/UserAvatar';
import { useMe } from '@/features/auth/useMe';
import { useMyStacks } from '@/features/stacks/queries';
import { useUnreadCount } from '@/features/notifications/api';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { useDrawer } from '@/stores/ui';

/** 휴대폰 하단 내비게이션: 피드 · 탐색 · Stack(내 Stack 서랍) · 알림 · 나 */
export function BottomNav() {
  const { pathname } = useLocation();
  const drawerOpen = useDrawer((s) => s.open);
  const setDrawer = useDrawer((s) => s.setOpen);
  const me = useMe();
  const { data: stacks } = useMyStacks();
  const unread = stacks?.some((s) => s.unread > 0 || s.mentions > 0) ?? false;
  const unreadNotes = useUnreadCount().data ?? 0;

  const active = drawerOpen
    ? 'stacks'
    : pathname === '/'
      ? 'feed'
      : pathname.startsWith('/explore')
        ? 'explore'
        : pathname === '/notifications'
          ? 'notifications'
          : pathname === '/settings'
            ? 'me'
            : null;

  return (
    <nav
      aria-label="하단 메뉴"
      className="relative z-30 shrink-0 border-t border-border bg-bg/90 backdrop-blur-md"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="grid h-14 grid-cols-5">
        <Tab to="/" label="피드" active={active === 'feed'} icon={<Newspaper className="size-5" />} />
        <Tab to="/explore" label="탐색" active={active === 'explore'} icon={<Compass className="size-5" />} />
        <Tab label="Stack" active={active === 'stacks'} dot={unread} onClick={() => setDrawer(!drawerOpen)} icon={<Layers className="size-5" />} />
        <Tab to="/notifications" label="알림" active={active === 'notifications'} dot={unreadNotes > 0 && active !== 'notifications'} icon={<Bell className="size-5" />} />
        <Tab
          to="/settings"
          label="나"
          active={active === 'me'}
          icon={
            <Swap id={me.data ? 'user' : 'guest'}>
              {me.data ? <UserAvatar userId={me.data.id} name={me.data.displayName} url={me.data.avatarUrl} className="size-[22px] text-[10px]" /> : <User className="size-5" />}
            </Swap>
          }
        />
      </ul>
    </nav>
  );
}

function Tab({ to, onClick, label, icon, active, dot }: { to?: string; onClick?: () => void; label: string; icon: ReactNode; active: boolean; dot?: boolean }) {
  const inner = (
    <>
      <span className="relative grid h-8 w-14 place-items-center">
        {active && <motion.span layoutId="bottom-nav-active" className="absolute inset-0 z-0 rounded-full bg-surface-2" transition={spring.snappy} />}
        <motion.span className="relative z-[1]" animate={{ y: active ? -1 : 0, scale: active ? 1.06 : 1 }} transition={spring.snappy}>
          {icon}
        </motion.span>
        <Pop show={!!dot} className="absolute top-1 right-3 size-2 rounded-full bg-accent ring-2 ring-bg">
          {null}
        </Pop>
      </span>
      <span className={cn('text-[11px] leading-none', active ? 'font-semibold' : 'font-medium')}>{label}</span>
    </>
  );
  const cls = cn(
    'flex h-full w-full flex-col items-center justify-center gap-1 transition-colors duration-150 [-webkit-tap-highlight-color:transparent]',
    active ? 'text-text' : 'text-text-subtle',
  );
  return (
    <li className="h-full">
      {to ? (
        <Link to={to} aria-current={active ? 'page' : undefined} className={cls}>
          <motion.span whileTap={{ scale: 0.92 }} transition={spring.snappy} className="flex flex-col items-center gap-1">
            {inner}
          </motion.span>
        </Link>
      ) : (
        <button type="button" onClick={onClick} aria-expanded={active} className={cls}>
          <motion.span whileTap={{ scale: 0.92 }} transition={spring.snappy} className="flex flex-col items-center gap-1">
            {inner}
          </motion.span>
        </button>
      )}
    </li>
  );
}
