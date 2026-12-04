import { cn } from '@/lib/cn';

/** 범위 슬라이더. center 면 가운데(0)에서부터 채워짐 (회전처럼 ± 값) */
export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  onCommit,
  label,
  center = false,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  label: string;
  center?: boolean;
  className?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  const mid = center ? ((0 - min) / (max - min)) * 100 : 0;
  const [a, b] = [Math.min(mid, pct), Math.max(mid, pct)];
  const track = `linear-gradient(to right, var(--c-border-strong) ${a}%, var(--c-accent) ${a}%, var(--c-accent) ${b}%, var(--c-border-strong) ${b}%)`;
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={onCommit}
      onKeyUp={onCommit}
      className={cn('stack-range w-full', className)}
      style={{ ['--track' as string]: track }}
    />
  );
}
