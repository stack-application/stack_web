import { Check, ChevronDown } from 'lucide-react';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from './Menu';
import { Swap } from './Swap';
import type { AnchorPlacement } from './useAnchoredPosition';

export type SelectOption<T extends string | number> = {
  value: T;
  label: string;
  icon?: ReactNode;
  /** 이 항목 위에 구분선 */
  separated?: boolean;
};

/** 고르기 (브라우저 기본 드롭다운 대신): 버튼 + 붙어 뜨는 메뉴. 고른 값은 체크 */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
  menuLabel,
  width = 220,
  size = 'sm',
  placement = 'bottom-start',
  className,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** 화면 읽기 프로그램용 이름 */
  label: string;
  /** 메뉴 맨 위 작은 제목 */
  menuLabel?: string;
  width?: number;
  /** sm: 작은 칸 옆 (h-8) · md: 입력 칸 옆 (h-10) */
  size?: 'sm' | 'md';
  placement?: AnchorPlacement;
  className?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex max-w-44 items-center gap-1.5 border border-border bg-surface text-text transition-colors hover:border-border-strong',
          size === 'sm' ? 'h-8 rounded-lg pr-2 pl-2.5 text-[12px]' : 'h-10 rounded-xl pr-2.5 pl-3 text-[14px]',
          open && 'border-border-strong',
          className,
        )}
      >
        <Swap id={String(value)} inline>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {cur?.icon && <span className="grid shrink-0 place-items-center text-text-muted">{cur.icon}</span>}
            <span className="truncate">{cur?.label ?? ''}</span>
          </span>
        </Swap>
        <ChevronDown className={cn('size-3.5 shrink-0 text-text-subtle transition-transform', open && 'rotate-180')} />
      </button>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} label={label} width={width} placement={placement}>
        {menuLabel && <MenuLabel>{menuLabel}</MenuLabel>}
        <ScrollArea outerClassName="max-h-72">
          {options.map((o) => (
            <div key={String(o.value)}>
              {o.separated && <MenuSeparator />}
              <MenuItem
                icon={o.icon}
                hint={o.value === value ? <Check className="size-3.5 text-accent" /> : undefined}
                onSelect={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
              >
                {o.label}
              </MenuItem>
            </div>
          ))}
        </ScrollArea>
      </Menu>
    </>
  );
}
