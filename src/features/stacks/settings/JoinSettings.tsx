import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, LayoutGroup, motion, Reorder, useDragControls } from 'motion/react';
import {
  AlignLeft,
  Check,
  CheckSquare,
  ChevronDown,
  CircleDot,
  Copy,
  DoorClosed,
  DoorOpen,
  GripVertical,
  Link2,
  ListChecks,
  Mail,
  MessageSquareText,
  Plus,
  ShieldCheck,
  Trash2,
  Type,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Collapse } from '@/components/ui/Collapse';
import { Dialog } from '@/components/ui/Dialog';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { Switch } from '@/features/widgets/inspector/fields';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { emptyValue, JoinQuestionField, type JoinValue } from '../members/JoinQuestionField';
import { createInvite, inviteState, inviteUrl, invitesKey, revokeInvite, updateJoinSettings, useInvites, type Invite, type JoinMode } from '../members/api';
import type { JoinQuestion, JoinQuestionType, StackSummary } from '../types';

const MODES: { id: JoinMode; label: string; desc: string; icon: ReactNode }[] = [
  { id: 'open', label: '누구나 바로', desc: '가입하기를 누르면 바로 멤버가 돼요.', icon: <DoorOpen className="size-4" /> },
  { id: 'approval', label: '승인 후 가입', desc: '가입 신청을 운영진이 확인해요. 질문을 둘 수 있어요.', icon: <ShieldCheck className="size-4" /> },
  { id: 'invite', label: '초대로만', desc: '초대 링크를 받은 사람만 가입할 수 있어요.', icon: <Mail className="size-4" /> },
  { id: 'closed', label: '가입 중단', desc: '잠시 가입을 받지 않아요. 초대 링크도 막혀요.', icon: <DoorClosed className="size-4" /> },
];

const TYPES: { id: JoinQuestionType; label: string; desc: string; icon: LucideIcon }[] = [
  { id: 'short', label: '단답', desc: '한 줄 (100자)', icon: Type },
  { id: 'long', label: '장문', desc: '여러 줄 (1000자)', icon: AlignLeft },
  { id: 'single', label: '하나 고르기', desc: '선택지 중 하나', icon: CircleDot },
  { id: 'multi', label: '여러 개 고르기', desc: '선택지 중 여러 개', icon: ListChecks },
  { id: 'agree', label: '동의', desc: '체크해서 동의', icon: CheckSquare },
];
const typeOf = (t: JoinQuestionType) => TYPES.find((x) => x.id === t)!;
const isChoice = (t: JoinQuestionType) => t === 'single' || t === 'multi';
const MAX_QUESTIONS = 10;
const MAX_OPTIONS = 10;
const clean = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, '');

// ── 초안 (저장 막대에서 한꺼번에) ─────────────────────────────────────────────
const norm = (qs: JoinQuestion[]) =>
  JSON.stringify(qs.map((q) => [q.id, q.type, q.title.trim(), q.description.trim(), q.required, isChoice(q.type) ? q.options.map((o) => o.trim()) : []]));

export function useJoinDraft(stack: StackSummary) {
  const [mode, setMode] = useState<JoinMode>(stack.joinMode);
  const [questions, setQuestions] = useState<JoinQuestion[]>(stack.joinQuestions);
  useEffect(() => setMode(stack.joinMode), [stack.joinMode]);
  // 서버 질문이 바뀌면(다른 관리자 · 처음 불러오기), 내가 손대지 않았을 때만 따라감
  const lastBase = useRef(stack.joinQuestions);
  useEffect(() => {
    const untouched = norm(questions) === norm(lastBase.current);
    lastBase.current = stack.joinQuestions;
    if (untouched) setQuestions(stack.joinQuestions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stack.joinQuestions]);

  const dirty = mode !== stack.joinMode || norm(questions) !== norm(stack.joinQuestions);
  const problem = questions.some((q) => !q.title.trim())
    ? '가입 질문의 제목을 입력해 주세요'
    : questions.some((q) => isChoice(q.type) && q.options.filter((o) => o.trim()).length < 2)
      ? '고르기 질문에는 선택지를 2개 이상 넣어 주세요'
      : questions.some((q) => isChoice(q.type) && q.options.some((o) => !o.trim()))
        ? '비어 있는 선택지가 있어요'
        : questions.some((q) => isChoice(q.type) && new Set(q.options.map((o) => o.trim())).size !== q.options.length)
          ? '같은 선택지가 있어요'
          : null;

  const update = (id: string, patch: Partial<JoinQuestion>) => setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  return {
    label: '참여',
    mode,
    setMode,
    questions,
    setQuestions,
    dirty,
    problem,
    add: () => {
      const id = crypto.randomUUID();
      setQuestions((qs) => [...qs, { id, type: 'short', title: '', description: '', required: true, options: [] }]);
      return id;
    },
    update,
    setType: (id: string, type: JoinQuestionType) =>
      setQuestions((qs) =>
        qs.map((q) => (q.id === id ? { ...q, type, options: isChoice(type) ? (q.options.length >= 2 ? q.options : ['', '']) : q.options } : q)),
      ),
    remove: (id: string) => setQuestions((qs) => qs.filter((q) => q.id !== id)),
    reset: () => {
      setMode(stack.joinMode);
      setQuestions(stack.joinQuestions);
    },
    save: () => updateJoinSettings(stack.id, mode, questions),
  };
}
export type JoinDraft = ReturnType<typeof useJoinDraft>;

export function JoinSettings({ stack, draft, locked }: { stack: StackSummary; draft: JoinDraft; locked: boolean }) {
  const group = useId();
  return (
    <div className="flex flex-col gap-3" inert={locked}>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-[15px] font-semibold">가입 방식</h2>
        <LayoutGroup id={group}>
          <div role="radiogroup" aria-label="가입 방식" className="mt-4 grid gap-2 sm:grid-cols-2">
            {MODES.map((m) => {
              const on = draft.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => draft.setMode(m.id)}
                  className={cn(
                    'relative flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors duration-150',
                    on ? 'border-transparent' : 'border-border hover:border-border-strong',
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="join-mode"
                      className="absolute inset-0 z-0 rounded-xl bg-accent-soft ring-1 ring-accent"
                      transition={spring.snappy}
                    />
                  )}
                  <span
                    className={cn(
                      'relative z-[1] grid size-8 shrink-0 place-items-center rounded-lg transition-colors',
                      on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-text-muted',
                    )}
                  >
                    {m.icon}
                  </span>
                  <span className="relative z-[1] min-w-0">
                    <span className="block text-[14px] font-medium">{m.label}</span>
                    <span className="mt-0.5 block text-[12px] leading-relaxed text-text-muted">{m.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </section>

      <AnimatePresence initial={false}>
        {draft.mode === 'approval' && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <Questions draft={draft} />
          </Collapse>
        )}
      </AnimatePresence>

      <InviteLinks stack={stack} locked={locked} />
    </div>
  );
}

// ── 가입 질문 ────────────────────────────────────────────────────────────
function Questions({ draft }: { draft: JoinDraft }) {
  const [open, setOpen] = useState<string | null>(null);
  const qs = draft.questions;
  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <MessageSquareText className="size-4 text-text-muted" />
            가입 질문
          </h2>
          <p className="mt-0.5 text-sm text-text-muted">가입 신청할 때 답하는 질문이에요. 끌어서 순서를 바꿔요. 질문이 없으면 바로 신청돼요.</p>
        </div>
        <Button
          variant="secondary"
          className="shrink-0"
          icon={<Plus className="size-4" />}
          disabled={qs.length >= MAX_QUESTIONS}
          onClick={() => setOpen(draft.add())}
        >
          질문 추가
        </Button>
      </div>

      <div className="mt-4">
        <Swap id={qs.length ? 'list' : 'empty'}>
          {qs.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-border-strong px-6 py-8 text-center">
              <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
                <MessageSquareText className="size-4" />
              </span>
              <p className="mt-3 text-[14px] font-medium text-text-muted">아직 질문이 없어요</p>
              <p className="mt-1 text-[12px] text-text-subtle">단답 · 장문 · 고르기 · 동의 질문을 최대 {MAX_QUESTIONS}개까지 둘 수 있어요.</p>
            </div>
          ) : (
            <Reorder.Group axis="y" values={qs} onReorder={draft.setQuestions} className="flex flex-col gap-1.5">
              <AnimatePresence initial={false}>
                {qs.map((q, i) => (
                  <QuestionRow key={q.id} q={q} index={i} draft={draft} open={open === q.id} onToggle={() => setOpen(open === q.id ? null : q.id)} />
                ))}
              </AnimatePresence>
            </Reorder.Group>
          )}
        </Swap>
        <p className="mt-2 text-right text-[11px] text-text-subtle tabular-nums">
          {qs.length} / {MAX_QUESTIONS}
        </p>
      </div>
    </section>
  );
}

function QuestionRow({ q, index, draft, open, onToggle }: { q: JoinQuestion; index: number; draft: JoinDraft; open: boolean; onToggle: () => void }) {
  const controls = useDragControls();
  const T = typeOf(q.type);
  return (
    <Reorder.Item
      value={q}
      dragListener={false}
      dragControls={controls}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={spring.smooth}
      whileDrag={{ scale: 1.01, boxShadow: '0 12px 32px rgb(0 0 0 / 0.3)', zIndex: 10 }}
      className="list-none"
    >
      <div className={cn('overflow-hidden rounded-xl border bg-bg transition-colors', open ? 'border-border-strong' : 'border-border')}>
        {/* 줄 어디를 눌러도 펼치기 · 접기 (손잡이 · 삭제 제외) */}
        <div
          onClick={(e) => !(e.target as HTMLElement).closest('[data-no-toggle]') && onToggle()}
          className="flex cursor-pointer items-center gap-2 px-2.5 py-2"
        >
          <span
            data-no-toggle
            onPointerDown={(e) => controls.start(e)}
            aria-label="끌어서 순서 바꾸기"
            className="grid size-7 cursor-grab touch-none place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </span>
          <span className="w-4 shrink-0 text-center text-[12px] text-text-subtle tabular-nums">{index + 1}</span>
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-text-muted">
            <T.icon className="size-3.5" />
          </span>
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <span className={cn('truncate text-[14px]', q.title.trim() ? 'font-medium' : 'text-text-subtle')}>{q.title.trim() || '제목 없는 질문'}</span>
            <span className="hidden shrink-0 text-[11px] text-text-subtle sm:inline">{T.label}</span>
            {q.required && <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">필수</span>}
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? '질문 접기' : '질문 펼치기'}
            className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
          >
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring.snappy} className="grid place-items-center">
              <ChevronDown className="size-4" />
            </motion.span>
          </button>
          <Tooltip label="삭제" side="top">
            <button
              type="button"
              data-no-toggle
              aria-label="질문 삭제"
              onClick={() => draft.remove(q.id)}
              className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] hover:text-danger"
            >
              <Trash2 className="size-3.5" />
            </button>
          </Tooltip>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
              <QuestionEditor q={q} index={index} draft={draft} />
            </Collapse>
          )}
        </AnimatePresence>
      </div>
    </Reorder.Item>
  );
}

function QuestionEditor({ q, index, draft }: { q: JoinQuestion; index: number; draft: JoinDraft }) {
  const group = useId();
  const set = (patch: Partial<JoinQuestion>) => draft.update(q.id, patch);
  const [preview, setPreview] = useState<JoinValue>(() => emptyValue(q));
  useEffect(() => setPreview(emptyValue(q)), [q.type]); // eslint-disable-line react-hooks/exhaustive-deps
  const titleLen = [...q.title].length;
  const dupes = useMemo(() => {
    const seen = new Map<string, number>();
    for (const o of q.options) seen.set(o.trim(), (seen.get(o.trim()) ?? 0) + 1);
    return seen;
  }, [q.options]);

  return (
    <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
      {/* 형식 */}
      <div>
        <p className="mb-1.5 text-[13px] text-text-muted">형식</p>
        <LayoutGroup id={group}>
          <div role="radiogroup" aria-label="질문 형식" className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {TYPES.map((t) => {
              const on = q.type === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => draft.setType(q.id, t.id)}
                  className={cn(
                    'relative flex flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors',
                    on ? 'border-transparent' : 'border-border hover:border-border-strong',
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="q-type"
                      className="absolute inset-0 z-0 rounded-lg bg-surface-2 ring-1 ring-border-strong"
                      transition={spring.snappy}
                    />
                  )}
                  <t.icon className={cn('relative z-[1] size-4', on ? 'text-text' : 'text-text-subtle')} />
                  <span className={cn('relative z-[1] text-[12px]', on ? 'font-medium text-text' : 'text-text-muted')}>{t.label}</span>
                  <span className="relative z-[1] text-[11px] text-text-subtle">{t.desc}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      {/* 제목 · 설명 */}
      <div className="grid gap-3">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[13px]">
            <span className="text-text-muted">{q.type === 'agree' ? '동의할 내용' : '질문'}</span>
            <span className={cn('text-[11px] tabular-nums', titleLen > 100 ? 'text-danger' : 'text-text-subtle')}>{titleLen}/100</span>
          </div>
          <input
            value={q.title}
            maxLength={100}
            aria-label="질문 제목"
            placeholder={q.type === 'agree' ? '예: Stack 규칙을 읽었고 지킬게요' : '예: 어떻게 알고 오셨나요?'}
            onChange={(e) => set({ title: clean(e.target.value) })}
            className={cn(
              'h-9 w-full rounded-lg border bg-bg px-3 text-[13px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent',
              q.title.trim() ? 'border-border-strong' : 'border-danger/60',
            )}
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[13px]">
            <span className="text-text-muted">설명 (선택)</span>
            <span className="text-[11px] text-text-subtle tabular-nums">{[...q.description].length}/200</span>
          </div>
          <input
            value={q.description}
            maxLength={200}
            aria-label="질문 설명"
            placeholder="답할 때 참고할 내용"
            onChange={(e) => set({ description: clean(e.target.value) })}
            className="h-9 w-full rounded-lg border border-border-strong bg-bg px-3 text-[13px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
          />
        </div>
      </div>

      {/* 선택지 (고르기) */}
      <AnimatePresence initial={false}>
        {isChoice(q.type) && (
          <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[13px]">
                <span className="text-text-muted">선택지 (2~{MAX_OPTIONS}개)</span>
                <span className="text-[11px] text-text-subtle tabular-nums">
                  {q.options.length}/{MAX_OPTIONS}
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                <AnimatePresence initial={false}>
                  {q.options.map((o, i) => {
                    const dup = !!o.trim() && (dupes.get(o.trim()) ?? 0) > 1;
                    return (
                      <motion.li
                        key={i}
                        layout
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={spring.smooth}
                        className="flex items-center gap-2"
                      >
                        <span
                          aria-hidden
                          className={cn('size-3.5 shrink-0 border-2 border-border-strong', q.type === 'single' ? 'rounded-full' : 'rounded-[4px]')}
                        />
                        <input
                          value={o}
                          maxLength={50}
                          aria-label={`선택지 ${i + 1}`}
                          placeholder={`선택지 ${i + 1}`}
                          onChange={(e) => set({ options: q.options.map((x, j) => (j === i ? clean(e.target.value) : x)) })}
                          onKeyDown={(e) => {
                            // Enter: 다음 선택지 (마지막이면 새로 추가)
                            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                            e.preventDefault();
                            const list = (e.currentTarget.closest('ul') as HTMLElement).querySelectorAll('input');
                            if (i < list.length - 1) (list[i + 1] as HTMLInputElement).focus();
                            else if (q.options.length < MAX_OPTIONS) {
                              set({ options: [...q.options, ''] });
                              requestAnimationFrame(() => (e.target as HTMLElement).closest('ul')?.querySelectorAll('input')[i + 1]?.focus());
                            }
                          }}
                          className={cn(
                            'h-9 min-w-0 flex-1 rounded-lg border bg-bg px-3 text-[13px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent',
                            dup || !o.trim() ? 'border-danger/60' : 'border-border-strong',
                          )}
                        />
                        <Tooltip label="선택지 빼기" side="top">
                          <button
                            type="button"
                            aria-label={`선택지 ${i + 1} 빼기`}
                            disabled={q.options.length <= 2}
                            onClick={() => set({ options: q.options.filter((_, j) => j !== i) })}
                            className="grid size-8 shrink-0 place-items-center rounded-lg text-text-subtle transition-colors enabled:hover:bg-surface-2 enabled:hover:text-text disabled:opacity-35"
                          >
                            <X className="size-3.5" />
                          </button>
                        </Tooltip>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
              <button
                type="button"
                disabled={q.options.length >= MAX_OPTIONS}
                onClick={() => set({ options: [...q.options, ''] })}
                className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-text-muted transition-colors enabled:hover:bg-surface-2 enabled:hover:text-text disabled:opacity-40"
              >
                <Plus className="size-3.5" />
                선택지 추가
              </button>
            </div>
          </Collapse>
        )}
      </AnimatePresence>

      <Switch
        label={q.type === 'agree' ? '체크해야 신청할 수 있어요' : '꼭 답해야 해요'}
        description={q.type === 'agree' ? '끄면 동의하지 않아도 신청할 수 있어요.' : '끄면 비워 두고 신청할 수 있어요.'}
        checked={q.required}
        onChange={(required) => set({ required })}
      />

      {/* 신청하는 사람에게 보이는 모습 */}
      <div className="rounded-xl border border-dashed border-border-strong p-4">
        <p className="mb-3 text-[11px] font-medium text-text-subtle">미리보기 · 신청하는 사람에게 이렇게 보여요</p>
        <JoinQuestionField q={q} index={index} value={preview} onChange={setPreview} />
      </div>
    </div>
  );
}

// ── 초대 링크 (만들기는 팝업에서 · 바로 반영) ───────────────────────────────
const EXPIRES: { id: string; label: string; hours: number | null }[] = [
  { id: '1h', label: '1시간', hours: 1 },
  { id: '1d', label: '1일', hours: 24 },
  { id: '7d', label: '7일', hours: 168 },
  { id: '30d', label: '30일', hours: 720 },
  { id: 'never', label: '만료 없음', hours: null },
];
const USES: { id: string; label: string; n: number | null }[] = [
  { id: '1', label: '1회', n: 1 },
  { id: '10', label: '10회', n: 10 },
  { id: '100', label: '100회', n: 100 },
  { id: 'inf', label: '제한 없음', n: null },
];

function InviteLinks({ stack, locked }: { stack: StackSummary; locked: boolean }) {
  const invites = useInvites(stack.id, true);
  const [creating, setCreating] = useState(false);
  const list = (invites.data ?? []).filter((i) => inviteState(i) === 'ok');

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Link2 className="size-4 text-text-muted" />
            초대 링크
          </h2>
          <p className="mt-0.5 text-sm text-text-muted">링크로 들어온 사람은 승인 없이 바로 가입해요. 만들기 · 취소는 바로 반영돼요.</p>
        </div>
        <Button variant="primary" className="shrink-0" icon={<Plus className="size-4" />} disabled={locked} onClick={() => setCreating(true)}>
          만들기
        </Button>
      </div>

      <div className="mt-4">
        <Swap id={invites.isPending ? 'loading' : list.length ? 'list' : 'empty'}>
          {invites.isPending ? (
            <div className="h-12" />
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-text-subtle">쓸 수 있는 초대 링크가 없어요</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              <AnimatePresence initial={false}>
                {list.map((i) => (
                  <InviteRow key={i.code} stack={stack} invite={i} />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </Swap>
      </div>

      <CreateInviteDialog stack={stack} open={creating} onClose={() => setCreating(false)} />
    </section>
  );
}

/** 초대 링크 만들기: 만료 · 사용 횟수를 고르고 만들면, 같은 창에서 바로 복사 */
function CreateInviteDialog({ stack, open, onClose }: { stack: StackSummary; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [expires, setExpires] = useState('7d');
  const [uses, setUses] = useState('inf');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // 열 때마다 처음부터
  useEffect(() => {
    if (!open) return;
    setExpires('7d');
    setUses('inf');
    setMade(null);
    setCopied(false);
  }, [open]);

  const make = async () => {
    setBusy(true);
    try {
      const code = await createInvite(stack.id, EXPIRES.find((e) => e.id === expires)!.hours, USES.find((u) => u.id === uses)!.n);
      await qc.invalidateQueries({ queryKey: invitesKey(stack.id) });
      setMade(inviteUrl(stack.slug, code));
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!made) return;
    await navigator.clipboard.writeText(made);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };
  const exp = EXPIRES.find((e) => e.id === expires)!;
  const use = USES.find((u) => u.id === uses)!;

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      dismissable={!busy}
      title={made ? '초대 링크를 만들었어요' : '초대 링크 만들기'}
      description={made ? '이 링크를 받은 사람은 승인 없이 바로 가입해요.' : '언제까지, 몇 번 쓸 수 있는지 정해요.'}
    >
      <Swap id={made ? 'made' : 'form'}>
        {made ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2 rounded-xl border border-border-strong bg-bg p-2 pl-3">
              <p className="min-w-0 flex-1 truncate text-[13px]">{made.replace(/^https?:\/\//, '')}</p>
              <Button
                variant="primary"
                className="shrink-0"
                onClick={() => void copy()}
                icon={
                  <Swap id={copied ? 'y' : 'n'} inline>
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  </Swap>
                }
              >
                {copied ? '복사됨' : '복사'}
              </Button>
            </div>
            <p className="text-[12px] text-text-subtle">
              {exp.hours === null ? '만료 없음' : `${exp.label} 뒤 만료`} · {use.n === null ? '사용 횟수 제한 없음' : `${use.n}번까지`}
            </p>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={onClose}>
                닫기
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <Picker label="만료" value={expires} onChange={setExpires} options={EXPIRES} />
            <Picker label="사용 횟수" value={uses} onChange={setUses} options={USES} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" disabled={busy} onClick={onClose}>
                취소
              </Button>
              <Button variant="primary" icon={<Link2 className="size-4" />} loading={busy} onClick={() => void make()}>
                만들기
              </Button>
            </div>
          </div>
        )}
      </Swap>
    </Dialog>
  );
}

function Picker({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
}) {
  const group = useId();
  return (
    <div>
      <p className="mb-1.5 text-[13px] text-text-muted">{label}</p>
      <LayoutGroup id={group}>
        <div role="radiogroup" aria-label={label} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={value === o.id}
              onClick={() => onChange(o.id)}
              className={cn(
                'relative h-9 rounded-lg border text-[12px] transition-colors',
                value === o.id ? 'border-transparent font-medium text-text' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              )}
            >
              {value === o.id && (
                <motion.span layoutId="pick" className="absolute inset-0 z-0 rounded-lg bg-surface-2 ring-1 ring-border-strong" transition={spring.snappy} />
              )}
              <span className="relative z-[1]">{o.label}</span>
            </button>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}

function InviteRow({ stack, invite }: { stack: StackSummary; invite: Invite }) {
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const url = inviteUrl(stack.slug, invite.code);
  const left = invite.expiresAt ? Math.max(0, new Date(invite.expiresAt).getTime() - Date.now()) : null;
  const leftText = left === null ? '만료 없음' : left > 86400e3 ? `${Math.ceil(left / 86400e3)}일 남음` : `${Math.max(1, Math.ceil(left / 3600e3))}시간 남음`;
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: -6 }}
      transition={spring.smooth}
      className="flex items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2.5"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px]">{url.replace(/^https?:\/\//, '')}</p>
        <p className="mt-0.5 text-[11px] text-text-subtle tabular-nums">
          {invite.uses}
          {invite.maxUses !== null ? ` / ${invite.maxUses}` : ''}회 사용 · {leftText}
        </p>
      </div>
      <Tooltip label={copied ? '복사됨' : '복사'} side="top">
        <button
          type="button"
          aria-label="초대 링크 복사"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1400);
          }}
          className="grid size-8 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
        >
          <Swap id={copied ? 'y' : 'n'} inline>
            {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
          </Swap>
        </button>
      </Tooltip>
      <Tooltip label="취소" side="top">
        <button
          type="button"
          aria-label="초대 링크 취소"
          onClick={async () => {
            try {
              await revokeInvite(stack.id, invite.code);
              await qc.invalidateQueries({ queryKey: invitesKey(stack.id) });
              toast('초대 링크를 취소했어요');
            } catch (e) {
              toast((e as Error).message, 'danger');
            }
          }}
          className="grid size-8 place-items-center rounded-lg text-text-muted transition-colors hover:bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] hover:text-danger"
        >
          <Trash2 className="size-4" />
        </button>
      </Tooltip>
    </motion.li>
  );
}
