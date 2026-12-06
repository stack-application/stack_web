import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CountBadge } from '@/components/ui/CountBadge';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

/** 패널 안의 링크 한 줄. 선택 배경이 항목 사이를 미끄러지듯 이동한다 (layoutId) */
export function NavItem({
  to,
  icon,
  label,
  active,
  unread = 0,
  badgeLabel = '새 글',
  emphasize = false,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  active: boolean;
  unread?: number;
  /** 배지 읽어 주는 이름 */
  badgeLabel?: string;
  /** 새 글이 있으면 글자를 진하게 */
  emphasize?: boolean;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] outline-offset-0 transition-colors duration-150',
        active ? 'text-text' : emphasize ? 'text-text' : 'text-text-muted hover:text-text',
      )}
    >
      {/*
        쌓임 순서: 배경은 z-0, 글자·아이콘·배지는 z-10.
        선택 배경은 새로 선택된 항목 안에 그려지므로, 아래로 이동할 때 DOM 순서상 위 항목들의 글자를
        덮을 수 있다 → z-index 로 모든 항목의 글자가 항상 배경보다 위에 오게 한다.
      */}
      {active ? (
        <motion.span layoutId="nav-active" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />
      ) : (
        <span className="absolute inset-0 z-0 rounded-lg bg-surface-2 opacity-0 transition-opacity duration-150 group-hover:opacity-60" />
      )}
      <span className={cn('relative z-10 grid size-[18px] shrink-0 place-items-center', active ? 'text-text' : 'text-text-subtle group-hover:text-text-muted')}>
        {icon}
      </span>
      <span className={cn('relative z-10 min-w-0 flex-1 truncate', (active || emphasize) && 'font-medium')}>{label}</span>
      <CountBadge count={active ? 0 : unread} tone="muted" label={badgeLabel} className="relative z-10" />
    </Link>
  );
}

export function NavSectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-10 items-center justify-between px-3 pt-3 text-xs font-medium text-text-subtle">
      <span>{children}</span>
      {action}
    </div>
  );
}
