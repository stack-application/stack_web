import { cn } from '@/lib/cn';

/** 단축키 표시: 키마다 작은 키 모양 (예: ['Ctrl', 'K']) */
export function Kbd({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)} aria-label={keys.join(' + ')}>
      {keys.map((k) => (
        <kbd
          key={k}
          aria-hidden
          className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-surface-2 px-1.5 font-sans text-[11px] leading-none font-medium text-text-subtle shadow-[inset_0_-1px_0_var(--c-border-strong)]"
        >
          {k}
        </kbd>
      ))}
    </span>
  );
}
