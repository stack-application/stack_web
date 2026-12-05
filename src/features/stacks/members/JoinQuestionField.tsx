import { Check } from 'lucide-react';
import { useId } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Pop } from '@/components/ui/Swap';
import { cn } from '@/lib/cn';
import type { JoinQuestion } from '../types';

export type JoinValue = string | string[] | boolean | null;

/** 형식별 처음 값 */
export const emptyValue = (q: JoinQuestion): JoinValue => (q.type === 'multi' ? [] : q.type === 'agree' ? false : q.type === 'single' ? null : '');

/** 필수 질문에 답했는지 */
export const answered = (q: JoinQuestion, v: JoinValue) =>
  q.type === 'agree' ? v === true : q.type === 'multi' ? Array.isArray(v) && v.length > 0 : typeof v === 'string' && v.trim().length > 0;

export const MAX_LEN: Record<'short' | 'long', number> = { short: 100, long: 1000 };

/** 가입 질문 하나 (신청 창 · 설정 미리보기에서 같이 씀) */
export function JoinQuestionField({
  q,
  index,
  value,
  onChange,
  disabled = false,
}: {
  q: JoinQuestion;
  index: number;
  value: JoinValue;
  onChange: (v: JoinValue) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const text = typeof value === 'string' ? value : '';
  const len = [...text].length;
  const title = q.title.trim() || '질문 제목';

  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      {q.type !== 'agree' && (
        <legend className="mb-2 w-full">
          <span className="flex items-baseline gap-1.5 text-[14px] font-medium">
            <span className="text-text-subtle tabular-nums">{index + 1}.</span>
            <span className="min-w-0 break-words">{title}</span>
            {q.required ? (
              <span className="text-accent" aria-label="필수">
                *
              </span>
            ) : (
              <span className="shrink-0 text-[12px] font-normal text-text-subtle">(선택)</span>
            )}
          </span>
          {q.description.trim() && <span className="mt-0.5 block text-[12px] leading-relaxed text-text-muted">{q.description}</span>}
        </legend>
      )}

      {(q.type === 'short' || q.type === 'long') && (
        <div className="flex flex-col gap-1">
          {q.type === 'short' ? (
            <input
              id={id}
              value={text}
              maxLength={MAX_LEN.short}
              onChange={(e) => onChange(e.target.value)}
              placeholder="답을 적어 주세요"
              className="h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[14px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
            />
          ) : (
            <textarea
              id={id}
              value={text}
              rows={4}
              maxLength={MAX_LEN.long}
              onChange={(e) => onChange(e.target.value)}
              placeholder="답을 적어 주세요"
              className="scroll-thin w-full resize-none rounded-lg border border-border-strong bg-bg px-3 py-2.5 text-[14px] leading-relaxed outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
            />
          )}
          <span className="self-end text-[11px] text-text-subtle tabular-nums">
            <AnimatedNumber value={len} />/{MAX_LEN[q.type]}
          </span>
        </div>
      )}

      {(q.type === 'single' || q.type === 'multi') && (
        <div role={q.type === 'single' ? 'radiogroup' : 'group'} className="flex flex-col gap-1.5">
          {q.options.map((o, i) => {
            const on = q.type === 'single' ? value === o : Array.isArray(value) && value.includes(o);
            return (
              <button
                key={`${i}-${o}`}
                type="button"
                role={q.type === 'single' ? 'radio' : 'checkbox'}
                aria-checked={on}
                onClick={() => {
                  if (q.type === 'single') onChange(on && !q.required ? null : o);
                  else {
                    const cur = Array.isArray(value) ? value : [];
                    onChange(on ? cur.filter((x) => x !== o) : q.options.filter((x) => x === o || cur.includes(x)));
                  }
                }}
                className={cn(
                  'flex min-h-10 items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-[14px] transition-colors',
                  on ? 'border-accent bg-accent-soft/50 text-text' : 'border-border-strong text-text-muted hover:border-text-subtle hover:text-text',
                )}
              >
                <Mark on={on} round={q.type === 'single'} />
                <span className="min-w-0 break-words">{o.trim() || `선택지 ${i + 1}`}</span>
              </button>
            );
          })}
        </div>
      )}

      {q.type === 'agree' && (
        <button
          type="button"
          role="checkbox"
          aria-checked={value === true}
          onClick={() => onChange(value !== true)}
          className={cn(
            'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors',
            value === true ? 'border-accent bg-accent-soft/50' : 'border-border-strong hover:border-text-subtle',
          )}
        >
          <span className="pt-0.5">
            <Mark on={value === true} round={false} />
          </span>
          <span className="min-w-0">
            <span className="flex items-baseline gap-1.5 text-[14px] font-medium">
              <span className="min-w-0 break-words">{title}</span>
              {q.required ? <span className="text-accent">*</span> : <span className="shrink-0 text-[12px] font-normal text-text-subtle">(선택)</span>}
            </span>
            {q.description.trim() && <span className="mt-0.5 block text-[12px] leading-relaxed text-text-muted">{q.description}</span>}
          </span>
        </button>
      )}
    </fieldset>
  );
}

/** 고르기 표시 (동그라미 · 네모) */
function Mark({ on, round }: { on: boolean; round: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-[18px] shrink-0 place-items-center border-2 transition-colors',
        round ? 'rounded-full' : 'rounded-[5px]',
        on ? 'border-accent bg-accent text-on-accent' : 'border-border-strong',
      )}
    >
      <Pop show={on} className="grid place-items-center">
        {round ? <span className="size-1.5 rounded-full bg-on-accent" /> : <Check className="size-3" strokeWidth={3} />}
      </Pop>
    </span>
  );
}
