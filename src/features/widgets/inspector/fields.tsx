import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { Slider } from '@/components/ui/Slider';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/** 설정 묶음 (제목 + 선택적으로 초기화) */
export function Section({ title, onReset, children }: { title: string; onReset?: () => void; children: ReactNode }) {
  return (
    <section className="border-b border-border px-4 py-4 last:border-b-0">
      <div className="mb-3 flex h-5 items-center justify-between">
        <h3 className="text-[12px] font-semibold text-text-subtle">{title}</h3>
        {onReset && (
          <Tooltip label="기본값으로" side="top">
            <button
              type="button"
              aria-label={`${title} 기본값으로`}
              onClick={onReset}
              className="grid size-6 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </Tooltip>
        )}
      </div>
      <div className="flex flex-col gap-3.5">{children}</div>
    </section>
  );
}

export function Field({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="text-text-muted">{label}</span>
        {value !== undefined && <span className="font-medium tabular-nums text-text">{value}</span>}
      </div>
      {children}
    </div>
  );
}

/** 슬라이더 + 굴러가는 값 */
export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const decimals = step < 1 ? 1 : 0;
  return (
    <Field
      label={label}
      value={
        <span className="inline-flex items-baseline">
          <AnimatedNumber value={value} format={(n) => n.toFixed(decimals)} />
          {unit && <span className="ml-0.5 text-text-subtle">{unit}</span>}
        </span>
      }
    >
      <Slider label={label} value={value} min={min} max={max} step={step} onChange={(v) => onChange(Number(v.toFixed(decimals)))} />
    </Field>
  );
}

/** 여러 개 중 하나 고르기 (선택 표시가 미끄러지듯 이동). value 가 어느 것과도 같지 않으면 표시 없음. badge = 모서리 작은 표시 */
export function Chips<T extends string>({
  value,
  options,
  onChange,
  cols = 3,
  label,
}: {
  value: T | null;
  options: { id: T; label: ReactNode; icon?: ReactNode; title?: string; badge?: string }[];
  onChange: (v: T) => void;
  cols?: number;
  label: string;
}) {
  const group = useId();
  return (
    <LayoutGroup id={group}>
      <div role="radiogroup" aria-label={label} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Tooltip key={o.id} label={o.title ?? o.badge} side="top" disabled={!o.title && !o.badge} className="grid">
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(o.id)}
                className={cn(
                  'relative flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border text-[12px] transition-colors duration-150',
                  on ? 'border-transparent font-medium text-text' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
                )}
              >
                <AnimatePresence initial={false}>
                  {on && (
                    <motion.span
                      layoutId="chip"
                      className="absolute inset-0 z-0 rounded-lg bg-surface-2 ring-1 ring-border-strong"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={spring.snappy}
                    />
                  )}
                </AnimatePresence>
                {o.icon && <span className="relative z-[1]">{o.icon}</span>}
                <span className="relative z-[1] truncate">{o.label}</span>
                {o.badge && <span aria-label={o.badge} className="absolute top-1 right-1 z-[1] size-1.5 rounded-full bg-accent" />}
              </button>
            </Tooltip>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

export function TextField({
  value,
  onChange,
  placeholder,
  maxLength,
  invalid,
  inputMode,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  invalid?: boolean;
  inputMode?: 'url' | 'text';
  label: string;
}) {
  return (
    <input
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={value}
      maxLength={maxLength}
      inputMode={inputMode}
      spellCheck={inputMode !== 'url'}
      autoCapitalize={inputMode === 'url' ? 'none' : undefined}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-9 w-full rounded-lg border bg-bg px-3 text-[13px] text-text outline-none transition-colors placeholder:text-text-subtle',
        invalid ? 'border-danger' : 'border-border-strong focus:border-accent',
      )}
    />
  );
}

/** 켜기/끄기 스위치 */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  /** 이름 아래 작은 설명 (있으면 이름을 진하게) */
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {description ? (
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 text-text">{label}</span>
          <span className="text-[11px] text-text-subtle">{description}</span>
        </span>
      ) : (
        <span className="text-text-muted">{label}</span>
      )}
      <span
        className={cn(
          'relative flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200',
          checked ? 'bg-accent' : 'bg-border-strong',
        )}
      >
        <motion.span
          className="size-4 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)]"
          initial={false}
          animate={{ x: checked ? 16 : 0 }}
          transition={spring.snappy}
        />
      </span>
    </button>
  );
}

/** 색: 테마 색(이름) 또는 직접 고른 #hex */
export function ColorField({
  value,
  onChange,
  tokens,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  tokens?: { id: string; label: string }[];
  label: string;
}) {
  const [custom, setCustom] = useState(value.startsWith('#') ? value : '#4169FF');
  const group = useId();
  return (
    <LayoutGroup id={group}>
      <div className="flex flex-wrap items-center gap-1.5">
        {tokens?.map((t) => (
          <Tooltip key={t.id} label={t.label} side="top">
            <button
              type="button"
              aria-label={t.label}
              aria-pressed={value === t.id}
              onClick={() => onChange(t.id)}
              className="relative size-7 rounded-full border border-border-strong"
              style={{ background: `var(--c-${t.id})` }}
            >
              {value === t.id && (
                <motion.span layoutId="ring" className="absolute -inset-[4px] rounded-full border-2 border-accent" transition={spring.snappy} />
              )}
            </button>
          </Tooltip>
        ))}
        <span className="relative flex">
          <ColorPicker
            value={value.startsWith('#') ? value : custom}
            onChange={(c) => {
              setCustom(c);
              onChange(c);
            }}
            label={label}
            className="size-7 rounded-full"
          />
          {value.startsWith('#') && (
            <motion.span layoutId="ring" className="pointer-events-none absolute -inset-[4px] rounded-full border-2 border-accent" transition={spring.snappy} />
          )}
        </span>
      </div>
    </LayoutGroup>
  );
}
