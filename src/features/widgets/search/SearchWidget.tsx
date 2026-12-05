import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type Ref } from 'react';
import { Pop } from '@/components/ui/Swap';
import { cn } from '@/lib/cn';
import { useSignals } from '../links';
import type { WidgetRow } from '../types';
import { readSearchConfig, type SearchConfig } from './searchConfig';

const SIZE: Record<SearchConfig['size'], { box: string; text: string; icon: string; min: number; max: number }> = {
  sm: { box: 'px-3 gap-2', text: 'text-[13px]', icon: 'size-4', min: 30, max: 40 },
  md: { box: 'px-3.5 gap-2.5', text: 'text-[14px]', icon: 'size-[18px]', min: 34, max: 48 },
  lg: { box: 'px-4 gap-3', text: 'text-[16px]', icon: 'size-5', min: 40, max: 56 },
};

/**
 * 검색창: 입력한 검색어를 연결된 글 목록 위젯에 보냄 (치는 동안 잠깐 쉬었다가, Enter 면 바로).
 * 높이는 위젯 칸에 맞춰 (크기마다 가장 작게 · 크게) — 한 줄짜리 칸에도 들어감.
 */
export function SearchWidget({ widget, measureRef }: { widget: WidgetRow; measureRef?: Ref<HTMLDivElement> }) {
  const c = readSearchConfig(widget.config);
  const sent = useSignals((s) => s.query[widget.id] ?? '');
  const [text, setText] = useState(sent);
  const timer = useRef<number | undefined>(undefined);
  const s = SIZE[c.size];

  const send = (v: string) => {
    window.clearTimeout(timer.current);
    useSignals.getState().setQuery(widget.id, v.trim());
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div className="relative flex size-full items-center [container-type:size]">
      {/* 높이 재기: 가장 작은 높이만큼만 (칸이 이보다 작아지지 않게) */}
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0" style={{ height: s.min }} />
      <div className="w-full">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className={cn(
            'flex w-full items-center transition-colors',
            s.box,
            c.look === 'filled'
              ? 'border border-transparent bg-surface-2 focus-within:border-accent'
              : 'border border-border-strong bg-bg focus-within:border-accent',
          )}
          style={{ borderRadius: c.radius, height: `clamp(${s.min}px, 100cqh, ${s.max}px)` }}
        >
          <Search className={cn('shrink-0 text-text-subtle', s.icon)} />
          <input
            value={text}
            maxLength={100}
            aria-label={c.placeholder || '검색'}
            placeholder={c.placeholder}
            onChange={(e) => {
              const v = e.target.value;
              setText(v);
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => send(v), 300);
            }}
            className={cn('h-full min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-text-subtle', s.text)}
          />
          <Pop show={!!text} className="grid shrink-0 place-items-center">
            <button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => {
                setText('');
                send('');
              }}
              className="grid size-6 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface hover:text-text"
            >
              <X className="size-3.5" />
            </button>
          </Pop>
          {c.showButton && (
            <button
              type="submit"
              className={cn('-mr-1.5 shrink-0 rounded-lg bg-accent px-3 py-1.5 font-medium text-on-accent transition-colors hover:bg-accent-hover', s.text)}
              style={{ borderRadius: Math.max(4, c.radius - 4) }}
            >
              검색
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
