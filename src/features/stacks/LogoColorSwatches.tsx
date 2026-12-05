import { LayoutGroup, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { useId } from 'react';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { STACK_COLORS } from './api';
import { Tooltip } from '@/components/ui/Tooltip';

/** "직접 고르기" 를 나타내는 색상환 테두리 (색 자체가 아니라 기능 표시) */
const HUE_RING = 'conic-gradient(#f2a0a0, #f2d08a, #b5dc8f, #8fd6c4, #8fc3eb, #a9a5f0, #e3a3e0, #f2a0a0)';

/**
 * Stack 로고 첫 글자 배경색 고르기: 기본 색 + 직접 고르기.
 * 선택 테두리는 하나만, 고른 곳으로 미끄러져 이동. 직접 고른 색이면 직접 고르기 버튼이 그 색으로 채워진다.
 */
export function LogoColorSwatches({
  value,
  onChange,
  size = 'md',
  className,
}: {
  value: string;
  onChange: (hex: string) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const group = useId();
  const current = value.toUpperCase();
  const custom = !STACK_COLORS.includes(current);
  const dim = size === 'md' ? 'size-8' : 'size-6';

  return (
    <LayoutGroup id={group}>
      <div className={cn('flex flex-wrap items-center', size === 'md' ? 'gap-2' : 'gap-1.5', className)}>
        {STACK_COLORS.map((c) => (
          <motion.button
            key={c}
            type="button"
            aria-label={`색 ${c}`}
            aria-pressed={current === c}
            onClick={() => onChange(c)}
            whileTap={{ scale: 0.88 }}
            transition={spring.snappy}
            className={cn('relative shrink-0 rounded-full outline-offset-2', dim)}
            style={{ background: c }}
          >
            {current === c && <Ring />}
          </motion.button>
        ))}

        <Tooltip label="직접 고르기" side="top" className="relative shrink-0">
          <ColorPicker value={value} onChange={(c) => onChange(c.slice(0, 7).toUpperCase())} label="로고 색" className={cn('rounded-full', dim)}>
            <span className="absolute inset-0 rounded-full" style={{ background: HUE_RING }} />
            <span className="absolute inset-[3px] grid place-items-center rounded-full bg-surface text-text-muted">
              <Plus className={size === 'md' ? 'size-4' : 'size-3.5'} />
            </span>
            {/* 직접 고른 색이면 안쪽을 그 색으로 */}
            <motion.span
              className="absolute inset-[3px] rounded-full"
              initial={false}
              animate={{ opacity: custom ? 1 : 0, scale: custom ? 1 : 0.4, backgroundColor: value }}
              transition={spring.snappy}
            />
          </ColorPicker>
          {custom && <Ring />}
        </Tooltip>
      </div>
    </LayoutGroup>
  );
}

/** 선택 테두리 (그룹 안에서 하나만, layoutId 로 이동) */
function Ring() {
  return (
    <motion.span
      layoutId="logo-color-ring"
      aria-hidden
      className="pointer-events-none absolute -inset-[3px] rounded-full border-2 border-text"
      transition={spring.snappy}
    />
  );
}
