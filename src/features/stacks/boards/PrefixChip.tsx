import { NamedIcon } from '@/features/icons/NamedIcon';
import { cn } from '@/lib/cn';
import type { Prefix } from './api';

/**
 * 말머리 표시 (목록 · 글 · 글쓰기 공통). 색은 [data-tone] (index.css) 으로 테마 따라.
 * 고른 말머리를 이 게시판에서 찾지 못하면(지워짐) 아무것도 그리지 않음
 */
export function PrefixChip({ prefix, size = 'sm', className }: { prefix: Prefix | null | undefined; size?: 'sm' | 'md'; className?: string }) {
  if (!prefix) return null;
  return (
    <span
      data-tone={prefix.color}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md font-medium whitespace-nowrap',
        'bg-[color-mix(in_srgb,var(--tone)_15%,transparent)] text-[var(--tone)]',
        size === 'sm' ? 'h-5 px-1.5 text-[11px]' : 'h-6 px-2 text-[12px]',
        className,
      )}
    >
      {prefix.icon && <NamedIcon name={prefix.icon} className={size === 'sm' ? 'size-3' : 'size-3.5'} />}
      {prefix.name}
    </span>
  );
}

/** 게시판 목록에서 글의 말머리 찾기 */
export const findPrefix = (boards: { id: string; prefixes: Prefix[] }[], boardId: string, prefixId: string | null) =>
  prefixId ? (boards.find((b) => b.id === boardId)?.prefixes.find((p) => p.id === prefixId) ?? null) : null;
