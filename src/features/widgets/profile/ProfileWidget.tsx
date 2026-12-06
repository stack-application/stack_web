import { CalendarCheck2, Crown, FileText, Heart, LogIn, MessageSquare, Settings, ShieldCheck, UserRound } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { Link, useLocation } from 'react-router';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Swap } from '@/components/ui/Swap';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { signInWithGoogle } from '@/features/auth/api';
import { useUserId } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { cn } from '@/lib/cn';
import type { WidgetRow } from '../types';
import { formatDay, readProfileConfig, ROLE_LABEL, useMyStackStats, type ProfileConfig } from './profileConfig';
import { Tooltip } from '@/components/ui/Tooltip';

const AVATAR: Record<ProfileConfig['avatarSize'], string> = { sm: 'size-11 text-base', md: 'size-14 text-xl', lg: 'size-20 text-3xl' };

/**
 * 사용자 프로필 정보: 보는 사람 자신의 정보 (Stack 마다 역할 · 가입일 · 방문 · 활동).
 * - 로그인 안 함: 로그인 안내 / 멤버 아님: 안내와 함께 내 정보
 * - measureRef: 내용의 실제 높이 (칸 높이가 모자라면 위젯이 늘어나도록)
 */
export function ProfileWidget({ widget, measureRef }: { widget: WidgetRow; measureRef?: Ref<HTMLDivElement> }) {
  const c = readProfileConfig(widget.config);
  const uid = useUserId();
  const me = useMe();
  const stats = useMyStackStats(widget.stack_id);
  const state = !uid ? 'guest' : me.data && !stats.isPending ? 'me' : 'loading';

  return (
    <div className={cn('size-full overflow-hidden', c.surface === 'card' && 'border border-border bg-surface')} style={{ borderRadius: c.radius }}>
      <div ref={measureRef} className={cn(c.surface === 'card' ? 'p-[clamp(14px,1.8cqw,22px)]' : 'py-1')}>
        {c.title.trim() && <p className={cn('mb-3 text-[13px] font-semibold text-text-muted', c.align === 'center' && 'text-center')}>{c.title}</p>}
        <Swap id={state}>
          {state === 'guest' ? <Guest c={c} /> : state === 'loading' ? <div className="h-24" aria-busy /> : <MeCard c={c} stackId={widget.stack_id} />}
        </Swap>
      </div>
    </div>
  );
}

/** 로그인한 사람: 사진 · 이름 · 역할 · 가입일 · 활동 */
function MeCard({ c, stackId }: { c: ProfileConfig; stackId: string }) {
  const me = useMe().data!;
  const stats = useMyStackStats(stackId).data;
  const role = stats?.role ?? null;
  const center = c.align === 'center' && c.layout === 'vertical';
  const rows: { show: boolean; icon: ReactNode; label: string; value: number; unit: string }[] = [
    { show: c.showVisits, icon: <CalendarCheck2 className="size-4" />, label: '방문', value: stats?.visits ?? 0, unit: '회' },
    { show: c.showPosts, icon: <FileText className="size-4" />, label: '쓴 글', value: stats?.posts ?? 0, unit: '개' },
    { show: c.showComments, icon: <MessageSquare className="size-4" />, label: '쓴 댓글', value: stats?.comments ?? 0, unit: '개' },
    { show: c.showLikes, icon: <Heart className="size-4" />, label: '보낸 좋아요', value: stats?.likes ?? 0, unit: '개' },
  ].filter((r) => r.show);

  return (
    <div className="flex flex-col">
      <div className={cn('flex gap-3.5', c.layout === 'vertical' ? 'flex-col' : 'items-center', center && 'items-center text-center')}>
        <div className="relative w-fit shrink-0">
          <UserAvatar userId={me.id} name={me.displayName} url={me.avatarUrl} className={AVATAR[c.avatarSize]} />
          <Tooltip label="내 프로필 설정" side="top" className="absolute -right-1 -bottom-1">
            <Link
              to="/settings"
              aria-label="내 프로필 설정"
              className="grid size-6 place-items-center rounded-full border-2 border-surface bg-surface-2 text-text-muted transition-colors hover:text-text"
            >
              <Settings className="size-3" />
            </Link>
          </Tooltip>
        </div>
        <div className="min-w-0">
          <div className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1', center && 'justify-center')}>
            <NameTag userId={me.id} name={me.displayName} className="text-[16px] font-semibold tracking-tight" />
            {c.showRole && (
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                  role ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-text-subtle',
                )}
              >
                {/* 멤버 목록과 같은 표시: 소유자 왕관 · 운영진 방패 */}
                {role === 'owner' && <Crown className="size-3" />}
                {role === 'admin' && <ShieldCheck className="size-3" />}
                {role ? ROLE_LABEL[role] : '멤버 아님'}
              </span>
            )}
          </div>
          {c.showHandle && <p className="mt-0.5 truncate text-[13px] text-text-muted">@{me.handle}</p>}
          {c.showJoined && stats?.joinedAt && <p className="mt-1 text-[12px] text-text-subtle">{formatDay(stats.joinedAt)} 가입</p>}
          {c.showJoined && stats && !stats.joinedAt && <p className="mt-1 text-[12px] text-text-subtle">아직 이 Stack 멤버가 아니에요</p>}
        </div>
      </div>

      {rows.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2.5 border-t border-border pt-4">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center gap-2.5 text-[14px]">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 text-text-muted">{r.icon}</span>
              <span className="min-w-0 flex-1 truncate text-text-muted">{r.label}</span>
              <span className="inline-flex items-baseline font-medium tabular-nums">
                <AnimatedNumber value={r.value} />
                <span className="ml-0.5 text-[12px] font-normal text-text-subtle">{r.unit}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Guest({ c }: { c: ProfileConfig }) {
  const { pathname } = useLocation();
  const center = c.align === 'center' || c.layout === 'vertical';
  return (
    <div className={cn('flex flex-col gap-3', center ? 'items-center text-center' : 'items-start')}>
      <span className={cn('grid place-items-center rounded-full bg-surface-2 text-text-subtle', AVATAR[c.avatarSize])}>
        <UserRound className="size-1/2" />
      </span>
      <div>
        <p className="text-[15px] font-semibold">로그인하면 내 정보가 보여요</p>
        <p className="mt-0.5 text-[13px] text-text-muted">방문 · 글 · 댓글 활동을 한눈에 볼 수 있어요.</p>
      </div>
      <button
        type="button"
        onClick={() => void signInWithGoogle(pathname)}
        className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover"
      >
        <LogIn className="size-4" />
        로그인
      </button>
    </div>
  );
}
