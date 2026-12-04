import type { StackIcon } from '@/features/stacks/types';
import { cn } from '@/lib/cn';

/** Stack 아이콘 (이모지 또는 이름 첫 글자) — 크기/모양은 바깥에서 지정 */
export function StackAvatar({ name, icon, className }: { name: string; icon: StackIcon; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('grid size-full place-items-center overflow-hidden font-semibold text-white select-none', className)}
      style={{ backgroundColor: icon.color }}
    >
      {icon.emoji ? <span className="text-[1.15em] leading-none">{icon.emoji}</span> : [...name][0]}
    </span>
  );
}
