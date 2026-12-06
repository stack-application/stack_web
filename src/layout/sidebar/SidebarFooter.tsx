import { motion } from 'motion/react';
import { Check, LogIn, LogOut, Monitor, Moon, Settings, Sun, User } from 'lucide-react';
import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { IconButton } from '@/components/ui/IconButton';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu';
import { toast } from '@/components/ui/Toaster';
import { Swap } from '@/components/ui/Swap';
import { Tooltip } from '@/components/ui/Tooltip';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { signInWithGoogle, signOut } from '@/features/auth/api';
import { useAuth } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { spring } from '@/lib/motion';
import { useThemeStore, type ThemeChoice } from '@/theme/store';

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: '시스템 설정', icon: Monitor },
  { value: 'light', label: '라이트', icon: Sun },
  { value: 'dark', label: '다크', icon: Moon },
];

/** 사이드바 맨 아래: 내 프로필 + 설정. compact = 얇은 사이드바용 (아바타만) */
export function SidebarFooter({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const ready = useAuth((s) => s.ready);
  const session = useAuth((s) => s.session);
  const me = useMe();
  const choice = useThemeStore((s) => s.choice);
  const setChoice = useThemeStore((s) => s.setChoice);
  const customThemes = useThemeStore((s) => s.customThemes);

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  const loading = !ready || (!!session && me.isPending);
  const profile = me.data;
  const stateKey = loading ? 'loading' : profile ? `user:${profile.id}` : 'guest';

  const avatar = loading ? (
    <span className="size-8 shrink-0 animate-pulse rounded-full bg-surface-2" />
  ) : profile ? (
    <UserAvatar userId={profile.id} name={profile.displayName} url={profile.avatarUrl} className="size-8 text-sm" />
  ) : (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-text-subtle">
      <User className="size-4" />
    </span>
  );

  return (
    <div
      className={compact ? 'flex w-full shrink-0 justify-center border-t border-border py-2' : 'flex shrink-0 items-center gap-1 border-t border-border px-3 py-3'}
      style={{ paddingBottom: compact ? 'max(0.5rem, env(safe-area-inset-bottom))' : 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      {compact ? (
        <Tooltip label={profile ? profile.displayName : '내 메뉴'}>
          <motion.button
            ref={ref}
            type="button"
            aria-label="내 메뉴"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            whileTap={{ scale: 0.94 }}
            transition={spring.snappy}
            className="grid size-10 place-items-center rounded-lg transition-colors duration-150 hover:bg-surface-2"
          >
            <Swap id={stateKey}>{avatar}</Swap>
          </motion.button>
        </Tooltip>
      ) : (
        <>
          <motion.button
            ref={ref}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            whileTap={{ scale: 0.98 }}
            transition={spring.snappy}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-surface-2"
          >
            <Swap id={stateKey} className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-2.5">
                {avatar}
                {loading ? (
                  <span className="h-3.5 w-24 animate-pulse rounded bg-surface-2" />
                ) : profile ? (
                  <span className="min-w-0">
                    <NameTag userId={profile.id} name={profile.displayName} className="flex text-[13px] font-semibold" />
                    <span className="block truncate text-xs text-text-subtle">@{profile.handle}</span>
                  </span>
                ) : (
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium">게스트</span>
                    <span className="block truncate text-xs text-text-subtle">로그인하고 참여하세요</span>
                  </span>
                )}
              </span>
            </Swap>
          </motion.button>

          <Tooltip label="설정" side="top">
            <IconButton aria-label="설정" onClick={() => navigate('/settings')}>
              <Settings className="size-4" />
            </IconButton>
          </Tooltip>
        </>
      )}

      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} placement="top-start" width={240} label="내 메뉴">
        {profile ? (
          <MenuLabel>{session?.user.email}</MenuLabel>
        ) : (
          <MenuItem
            icon={<LogIn className="size-4" />}
            onSelect={() => {
              setOpen(false);
              signInWithGoogle(pathname).catch((e: Error) => toast(e.message, 'danger'));
            }}
          >
            Google 로 로그인
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuLabel>테마</MenuLabel>
        {THEMES.map(({ value, label, icon: Icon }) => (
          <MenuItem
            key={value}
            icon={<Icon className="size-4" />}
            hint={choice === value ? <Check className="size-4 text-accent" /> : undefined}
            onSelect={() => setChoice(value)}
          >
            {label}
          </MenuItem>
        ))}
        {customThemes.map((t) => (
          <MenuItem
            key={t.id}
            icon={<span className="size-3.5 rounded-full border border-border-strong" style={{ background: t.colors.accent }} />}
            hint={choice === t.id ? <Check className="size-4 text-accent" /> : undefined}
            onSelect={() => setChoice(t.id)}
          >
            {t.name}
          </MenuItem>
        ))}
        <MenuSeparator />
        {profile?.handle && (
          <MenuItem icon={<User className="size-4" />} onSelect={() => go(`/u/${profile.handle}`)}>
            내 프로필
          </MenuItem>
        )}
        <MenuItem icon={<Settings className="size-4" />} onSelect={() => go('/settings')}>
          설정
        </MenuItem>
        {profile && (
          <MenuItem
            icon={<LogOut className="size-4" />}
            onSelect={async () => {
              setOpen(false);
              await signOut();
              toast('로그아웃했어요');
            }}
          >
            로그아웃
          </MenuItem>
        )}
      </Menu>
    </div>
  );
}
