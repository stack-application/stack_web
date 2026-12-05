import { AnimatePresence, motion } from 'motion/react';
import { Pipette } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { DARK, LIGHT } from '@/theme/builtins';
import { Tooltip } from './Tooltip';
import { Popover } from './Popover';

// ── 색 계산 ───────────────────────────────────────────────────────────────
interface HSVA {
  h: number; // 0~360
  s: number; // 0~1
  v: number; // 0~1
  a: number; // 0~1
}
interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_RE = /^#?([0-9a-f]{6}|[0-9a-f]{8})$/i;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function hexToRgba(hex: string): RGBA {
  const h = hex.replace('#', '');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}
function rgbaToHex({ r, g, b, a }: RGBA): string {
  const x = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${x(r)}${x(g)}${x(b)}${a < 0.999 ? x(a * 255) : ''}`.toUpperCase();
}
function rgbToHsv({ r, g, b, a }: RGBA, prevHue = 0): HSVA {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  let h = prevHue;
  if (d) {
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max, a };
}
function hsvToRgb({ h, s, v, a }: HSVA): RGBA {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return { r: f(5), g: f(3), b: f(1), a };
}
const hsvToHex = (c: HSVA) => rgbaToHex(hsvToRgb(c));

// ── 최근 색 · 기본 색 ───────────────────────────────────────────────────────
const RECENT_KEY = 'stack:recent-colors';
function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && HEX_RE.test(x)).slice(0, 10) : [];
  } catch {
    return [];
  }
}
function pushRecent(hex: string) {
  const list = [hex, ...loadRecent().filter((x) => x !== hex)].slice(0, 10);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* 저장 못 해도 무관 */
  }
}
const PALETTE = [
  ...new Set(
    (['accent', 'accent-hover', 'success', 'warning', 'danger', 'text', 'text-muted', 'surface-2', 'bg'] as const).flatMap((k) => [
      LIGHT.colors[k],
      DARK.colors[k],
    ]),
  ),
];

const supportsEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

// ── 색 버튼 + 편집기 ────────────────────────────────────────────────────────
/**
 * 색 견본 버튼. 누르면 색 편집기가 뜬다.
 * 채도·밝기 영역 · 색상 · 투명도 · HEX/RGB 입력 · 스포이트 · 최근/기본 색. 바꾸는 즉시 onChange.
 */
export function ColorPicker({
  value,
  onChange,
  label,
  className,
  children,
}: {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  /** 버튼 크기·모양 (주면 기본 size-8 rounded-md 대신) */
  className?: string;
  /** 버튼 안 내용 (주면 기본 색 채움·체커 대신) */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const startValue = useRef(value);

  const close = () => {
    if (value !== startValue.current) pushRecent(value);
    setOpen(false);
  };

  return (
    <>
      <motion.button
        ref={anchor}
        type="button"
        aria-label={`${label} 고르기`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (open) return close();
          startValue.current = value;
          setOpen(true);
        }}
        whileTap={{ scale: 0.92 }}
        transition={spring.snappy}
        className={cn(
          'relative shrink-0 overflow-hidden outline-offset-2',
          !children && 'checker border border-border-strong',
          className ?? 'size-8 rounded-md',
        )}
      >
        {children ?? <motion.span className="absolute inset-0" initial={false} animate={{ backgroundColor: value }} transition={{ duration: 0.15 }} />}
      </motion.button>
      <Popover open={open} anchor={anchor} onClose={close} label={`${label} 편집`}>
        <Editor value={value} onChange={onChange} initial={startValue.current} />
      </Popover>
    </>
  );
}

function Editor({ value, onChange, initial }: { value: string; onChange: (hex: string) => void; initial: string }) {
  const [c, setC] = useState<HSVA>(() => rgbToHsv(hexToRgba(value)));
  const [dragging, setDragging] = useState(false);
  const [recent] = useState(loadRecent);
  const lastEmitted = useRef(value);

  // 바깥(HEX 칸 등)에서 값이 바뀌면 따라감 (내가 보낸 값이면 무시 → 색상(hue) 유지)
  useEffect(() => {
    if (value.toUpperCase() === lastEmitted.current.toUpperCase()) return;
    lastEmitted.current = value;
    setC((prev) => rgbToHsv(hexToRgba(value), prev.h));
  }, [value]);

  const set = (next: Partial<HSVA>) => {
    setC((prev) => {
      const merged = { ...prev, ...next };
      const hex = hsvToHex(merged);
      lastEmitted.current = hex;
      onChange(hex);
      return merged;
    });
  };
  const setHex = (hex: string) => {
    const h = hex.startsWith('#') ? hex : `#${hex}`;
    if (!HEX_RE.test(h)) return;
    lastEmitted.current = h.toUpperCase();
    setC((prev) => rgbToHsv(hexToRgba(h), prev.h));
    onChange(h.toUpperCase());
  };

  const rgba = hsvToRgb(c);
  const hex = hsvToHex(c);
  const pure = hsvToHex({ h: c.h, s: 1, v: 1, a: 1 });
  const opaque = hex.slice(0, 7);
  const smooth = dragging ? 'none' : 'left 120ms var(--ease-out), top 120ms var(--ease-out)';

  return (
    <div className="flex flex-col gap-3">
      {/* 채도(가로) · 밝기(세로) */}
      <Area
        label="채도와 밝기"
        x={c.s}
        y={1 - c.v}
        onChange={(x, y) => set({ s: x, v: 1 - y })}
        onDragging={setDragging}
        className="h-40 rounded-lg"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pure})` }}
        thumbColor={opaque}
        transition={smooth}
      />

      {/* 색상 */}
      <Area
        label="색상"
        x={c.h / 360}
        onChange={(x) => set({ h: Math.min(359.9, x * 360) })}
        onDragging={setDragging}
        className="h-3 rounded-full"
        style={{ background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
        thumbColor={pure}
        transition={smooth}
      />

      {/* 투명도 */}
      <Area
        label="투명도"
        x={c.a}
        onChange={(x) => set({ a: Math.round(x * 100) / 100 })}
        onDragging={setDragging}
        className="checker h-3 rounded-full"
        overlay={`linear-gradient(to right, transparent, ${opaque})`}
        thumbColor={hex}
        transition={smooth}
      />

      {/* 미리보기(이전/지금) · HEX · 스포이트 */}
      <div className="flex items-center gap-2">
        <span className="checker relative flex h-8 w-11 shrink-0 overflow-hidden rounded-md border border-border-strong" aria-hidden>
          <Tooltip label="이전 색" side="top" className="flex-1">
            <span className="size-full" style={{ background: initial }} />
          </Tooltip>
          <motion.span className="flex-1" animate={{ backgroundColor: hex }} transition={{ duration: 0.12 }} />
        </span>
        <HexInput value={hex} onCommit={setHex} />
        {supportsEyeDropper && (
          <Tooltip label="화면에서 색 집기" side="top">
            <motion.button
              type="button"
              aria-label="화면에서 색 집기"
              whileTap={{ scale: 0.9 }}
              transition={spring.snappy}
              onClick={async () => {
                try {
                  const r = await new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open();
                  setHex(r.sRGBHex);
                } catch {
                  /* 취소 */
                }
              }}
              className="grid size-8 shrink-0 place-items-center rounded-md border border-border text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              <Pipette className="size-4" />
            </motion.button>
          </Tooltip>
        )}
      </div>

      {/* RGB · 투명도(%) */}
      <div className="grid grid-cols-4 gap-1.5">
        {(['r', 'g', 'b'] as const).map((k) => (
          <NumberInput
            key={k}
            label={k.toUpperCase()}
            value={Math.round(rgba[k])}
            max={255}
            onCommit={(n) => {
              const next = { ...rgba, [k]: n };
              lastEmitted.current = rgbaToHex(next);
              setC((prev) => rgbToHsv(next, prev.h));
              onChange(rgbaToHex(next));
            }}
          />
        ))}
        <NumberInput label="A%" value={Math.round(c.a * 100)} max={100} onCommit={(n) => set({ a: n / 100 })} />
      </div>

      {/* 최근 · 기본 색 */}
      {recent.length > 0 && <Swatches title="최근" colors={recent} current={hex} onPick={setHex} />}
      <Swatches title="기본 테마 색" colors={PALETTE} current={hex} onPick={setHex} />
    </div>
  );
}

/** 끌어서 고르는 영역 (2D 또는 가로 1D). 방향키로 미세 조정 */
function Area({
  label,
  x,
  y,
  onChange,
  onDragging,
  className,
  style,
  overlay,
  thumbColor,
  transition,
}: {
  label: string;
  x: number;
  y?: number;
  onChange: (x: number, y: number) => void;
  onDragging: (v: boolean) => void;
  className?: string;
  style?: React.CSSProperties;
  overlay?: string;
  thumbColor: string;
  transition: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const twoD = y !== undefined;
  const pick = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    onChange(clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height));
  };
  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuenow={Math.round(x * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      className={cn('relative cursor-crosshair touch-none outline-offset-2 select-none', className)}
      style={style}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onDragging(true);
        pick(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pick(e)}
      onPointerUp={() => onDragging(false)}
      onPointerCancel={() => onDragging(false)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.1 : 0.01;
        const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        const d = map[e.key];
        if (!d) return;
        e.preventDefault();
        onChange(clamp01(x + d[0]), clamp01((y ?? 0) + d[1]));
      }}
    >
      {overlay && <span className="absolute inset-0 rounded-[inherit]" style={{ background: overlay }} />}
      <span
        className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.3),0_1px_4px_rgb(0_0_0/0.4)]"
        style={{ left: `${x * 100}%`, top: twoD ? `${y * 100}%` : '50%', background: thumbColor, transition }}
      />
    </div>
  );
}

function HexInput({ value, onCommit }: { value: string; onCommit: (hex: string) => void }) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);
  const valid = HEX_RE.test(text);
  return (
    <input
      aria-label="HEX"
      value={text}
      spellCheck={false}
      maxLength={9}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const v = e.target.value.trim();
        setText(v);
        if (HEX_RE.test(v)) onCommit(v);
      }}
      onBlur={() => {
        setFocused(false);
        setText(value);
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={cn(
        'h-8 min-w-0 flex-1 rounded-md border bg-bg px-2 text-[13px] uppercase outline-none transition-colors',
        valid ? 'border-border focus:border-accent' : 'border-danger',
      )}
    />
  );
}

function NumberInput({ label, value, max, onCommit }: { label: string; value: number; max: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  return (
    <label className="flex flex-col items-center gap-0.5">
      <input
        inputMode="numeric"
        value={text}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 3);
          setText(v);
          if (v !== '') onCommit(Math.min(max, Number(v)));
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = Math.min(max, Math.max(0, value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)));
            setText(String(n));
            onCommit(n);
          }
        }}
        className="h-7 w-full rounded-md border border-border bg-bg text-center text-xs outline-none transition-colors focus:border-accent"
      />
      <span className="text-[10px] text-text-subtle">{label}</span>
    </label>
  );
}

function Swatches({ title, colors, current, onPick }: { title: string; colors: string[]; current: string; onPick: (hex: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] text-text-subtle">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {colors.map((col) => {
          const on = col.toUpperCase() === current.toUpperCase();
          return (
            <Tooltip key={col} label={col} side="top">
              <motion.button
                type="button"
                aria-label={col}
                onClick={() => onPick(col)}
                whileTap={{ scale: 0.85 }}
                transition={spring.snappy}
                className="checker relative size-5 overflow-hidden rounded-[5px] border border-border-strong outline-offset-1"
              >
                <span className="absolute inset-0" style={{ background: col }} />
                <AnimatePresence>
                  {on && (
                    <motion.span
                      className="absolute inset-0 rounded-[4px] ring-2 ring-white ring-inset"
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.6 }}
                      transition={spring.snappy}
                    />
                  )}
                </AnimatePresence>
              </motion.button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
