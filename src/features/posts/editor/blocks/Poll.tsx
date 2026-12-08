import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { BarChart3, Check, Clock, Lock, Plus, X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useMemo, useState } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Swap } from '@/components/ui/Swap';
import { IconButton } from '@/components/ui/IconButton';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

/**
 * 투표: 질문 · 선택지(2~10개) · 여러 개 고르기 · 마감. 질문과 선택지는 글 내용에, 고른 것 · 개수는 서버에.
 * 쓰기에서는 누르면 고치기 창, 보기(글 화면)에서는 누르면 투표 → 막대로 결과 (실시간)
 */
export interface PollOption {
  id: string;
  text: string;
}
export const POLL_LIMITS = { question: 200, option: 80, options: 10 };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OPTION_ID_RE = /^[a-z0-9]{1,12}$/;
export const newOptionId = () => Math.random().toString(36).slice(2, 10) || 'o';
export const newPollAttrs = () => ({
  id: crypto.randomUUID(),
  question: '',
  options: [
    { id: newOptionId(), text: '' },
    { id: newOptionId(), text: '' },
  ],
  multiple: false,
  closed: false,
  endsAt: null as string | null,
});

export const Poll = Node.create({
  name: 'poll',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    const json = <T,>(name: string, fallback: T) => ({
      default: fallback,
      parseHTML: (el: HTMLElement) => {
        try {
          return JSON.parse(el.getAttribute(`data-${name}`) ?? '') as T;
        } catch {
          return fallback;
        }
      },
      renderHTML: (a: Record<string, unknown>) => ({ [`data-${name}`]: JSON.stringify(a[name] ?? fallback) }),
    });
    return {
      id: { default: '', parseHTML: (el) => el.getAttribute('data-id') ?? '', renderHTML: (a) => ({ 'data-id': a.id }) },
      question: { default: '', parseHTML: (el) => el.getAttribute('data-question') ?? '', renderHTML: (a) => ({ 'data-question': a.question }) },
      options: json<PollOption[]>('options', []),
      multiple: json<boolean>('multiple', false),
      closed: json<boolean>('closed', false),
      // 마감 시간 (ISO, 없으면 직접 마감할 때까지)
      endsAt: { default: null, parseHTML: (el) => el.getAttribute('data-ends-at') || null, renderHTML: (a) => (a.endsAt ? { 'data-ends-at': a.endsAt } : {}) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-poll]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-poll': '' })],
  addNodeView: () => ReactNodeViewRenderer(PollView),
});

/** 보기 전에: 알맞은 값만 (sanitizeDoc) */
export function cleanPollAttrs(a: Record<string, unknown> | undefined) {
  if (!a || typeof a.id !== 'string' || !UUID_RE.test(a.id)) return null;
  // eslint-disable-next-line no-control-regex
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max) : '');
  const seen = new Set<string>();
  const options = (Array.isArray(a.options) ? a.options : [])
    .filter((o: { id?: unknown }) => typeof o?.id === 'string' && OPTION_ID_RE.test(o.id) && !seen.has(o.id) && !!seen.add(o.id))
    .slice(0, POLL_LIMITS.options)
    .map((o: { id: string; text?: unknown }) => ({ id: o.id, text: text(o.text, POLL_LIMITS.option) }));
  return { id: a.id, question: text(a.question, POLL_LIMITS.question), options, multiple: a.multiple === true, closed: a.closed === true, endsAt: cleanTime(a.endsAt) };
}

const cleanTime = (v: unknown) => {
  if (typeof v !== 'string' || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/** 마감 시간이 지났는지 · 남은 시간 (1분마다 다시 셈) */
function useDeadline(endsAt: string | null) {
  const [now, setNow] = useState(() => Date.now());
  const end = endsAt ? Date.parse(endsAt) : NaN;
  useEffect(() => {
    if (!Number.isFinite(end)) return;
    const left = end - Date.now();
    if (left <= 0) return;
    // 1분마다, 마감 순간에는 바로
    const t = window.setTimeout(() => setNow(Date.now()), Math.min(60_000, left + 50));
    return () => window.clearTimeout(t);
  }, [end, now]);
  if (!Number.isFinite(end)) return { ended: false, left: null as string | null, at: null as string | null };
  const ms = end - now;
  const at = formatDeadline(end);
  if (ms <= 0) return { ended: true, left: null, at };
  const m = Math.ceil(ms / 60_000);
  const left = m < 60 ? `${m}분 남음` : m < 60 * 24 ? `${Math.floor(m / 60)}시간 남음` : `${Math.floor(m / 60 / 24)}일 남음`;
  return { ended: false, left, at };
}
const formatDeadline = (t: number) => {
  const d = new Date(t);
  const h = d.getHours();
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// ── 어느 글의 투표인지 (글 화면이 알려 줌 — 없으면 보기만) ──
export interface PollPost {
  postId: string;
  /** 투표할 수 있는지 (가입한 멤버) */
  canVote: boolean;
}
export const PollPostContext = createContext<PollPost | null>(null);

type Counts = Map<string, Map<string, number>>;
const pollKey = (postId: string) => ['polls', postId] as const;

/** 이 글의 투표 개수 · 내가 고른 것 (실시간) */
function usePollData(postId: string | undefined) {
  const uid = useUserId();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...pollKey(postId ?? ''), uid],
    enabled: !!postId,
    staleTime: 30_000,
    queryFn: async () => {
      const [counts, mine] = await Promise.all([
        supabase.from('stack_poll_counts').select('poll_id, option_id, count').eq('post_id', postId!).returns<{ poll_id: string; option_id: string; count: number }[]>(),
        uid
          ? supabase.from('stack_poll_votes').select('poll_id, option_id').eq('post_id', postId!).returns<{ poll_id: string; option_id: string }[]>()
          : Promise.resolve({ data: [] as { poll_id: string; option_id: string }[], error: null }),
      ]);
      if (counts.error || mine.error) throw new Error('투표를 불러오지 못했어요.');
      const c: Counts = new Map();
      for (const r of counts.data) {
        if (!c.has(r.poll_id)) c.set(r.poll_id, new Map());
        c.get(r.poll_id)!.set(r.option_id, r.count);
      }
      const m = new Map<string, Set<string>>();
      for (const r of mine.data ?? []) {
        if (!m.has(r.poll_id)) m.set(r.poll_id, new Set());
        m.get(r.poll_id)!.add(r.option_id);
      }
      return { counts: c, mine: m };
    },
  });
  // 다른 사람이 투표하면 바로
  useEffect(() => {
    if (!postId) return;
    return live(
      `polls:${postId}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_poll_counts', filter: `post_id=eq.${postId}` }, () => {
            void qc.invalidateQueries({ queryKey: pollKey(postId) });
          }),
      () => void qc.invalidateQueries({ queryKey: pollKey(postId) }),
    );
  }, [postId, qc]);
  return q;
}

const VOTE_ERRORS: Record<string, string> = {
  not_member: '가입한 멤버만 투표할 수 있어요.',
  poll_closed: '마감된 투표예요.',
  poll_not_found: '지금은 투표할 수 없어요. 글이 바뀌었을 수 있어요.',
  post_not_found: '글을 찾을 수 없어요.',
  stack_pending_deletion: '삭제 예정인 Stack 이에요.',
  forbidden: '지금은 투표할 수 없어요.',
};

function PollView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const editing = editor.isEditable;
  const attrs = node.attrs as { id: string; question: string; options: PollOption[]; multiple: boolean; closed: boolean; endsAt: string | null };
  const [open, setOpen] = useState(false);
  // 막 넣은 빈 투표는 바로 고치기 창
  useEffect(() => {
    if (editing && !attrs.question && attrs.options.every((o) => !o.text)) setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <NodeViewWrapper className="my-3" contentEditable={false}>
      {editing ? (
        <button type="button" onClick={() => setOpen(true)} className={cn('block w-full text-left', selected && 'rounded-2xl ring-2 ring-accent ring-offset-2 ring-offset-bg')}>
          <PollCard attrs={attrs} preview />
        </button>
      ) : (
        <LivePoll attrs={attrs} />
      )}
      {editing && <PollDialog open={open} onClose={() => setOpen(false)} attrs={attrs} onSave={updateAttributes} />}
    </NodeViewWrapper>
  );
}

function LivePoll({ attrs }: { attrs: { id: string; question: string; options: PollOption[]; multiple: boolean; closed: boolean; endsAt: string | null } }) {
  const ctx = useContext(PollPostContext);
  const uid = useUserId();
  const qc = useQueryClient();
  const data = usePollData(ctx?.postId);
  const [busy, setBusy] = useState(false);
  const counts = data.data?.counts.get(attrs.id);
  const mine = data.data?.mine.get(attrs.id);
  const deadline = useDeadline(attrs.endsAt);

  const vote = async (optionId: string) => {
    if (!ctx || busy) return;
    if (!uid) return toast('로그인하고 투표해 보세요.');
    if (!ctx.canVote) return toast('가입한 멤버만 투표할 수 있어요.');
    if (attrs.closed || deadline.ended) return toast('마감된 투표예요.');
    const cur = new Set(mine ?? []);
    const next = attrs.multiple ? (cur.has(optionId) ? [...cur].filter((x) => x !== optionId) : [...cur, optionId]) : cur.has(optionId) ? [] : [optionId];
    const key = [...pollKey(ctx.postId), uid];
    const before = qc.getQueryData<{ counts: Counts; mine: Map<string, Set<string>> }>(key);
    // 먼저 화면에 (고른 것 · 개수)
    if (before) {
      const c = new Map(before.counts);
      const pc = new Map(c.get(attrs.id) ?? []);
      for (const o of cur) if (!next.includes(o)) pc.set(o, Math.max(0, (pc.get(o) ?? 0) - 1));
      for (const o of next) if (!cur.has(o)) pc.set(o, (pc.get(o) ?? 0) + 1);
      pc.set('*', Math.max(0, (pc.get('*') ?? 0) + (next.length ? 1 : 0) - (cur.size ? 1 : 0)));
      c.set(attrs.id, pc);
      const m = new Map(before.mine);
      m.set(attrs.id, new Set(next));
      qc.setQueryData(key, { counts: c, mine: m });
    }
    setBusy(true);
    const { error } = await supabase.rpc('vote_poll', { p_post: ctx.postId, p_poll: attrs.id, p_options: next });
    setBusy(false);
    if (error) {
      if (before) qc.setQueryData(key, before);
      toast(VOTE_ERRORS[error.message] ?? '투표하지 못했어요. 잠시 후 다시 시도해 주세요.', 'danger');
    }
    void qc.invalidateQueries({ queryKey: pollKey(ctx.postId) });
  };

  return <PollCard attrs={attrs} counts={counts} mine={mine} onVote={ctx ? vote : undefined} />;
}

/** 투표 상자 (쓰기 미리보기 · 보기 같은 모양) */
function PollCard({
  attrs,
  counts,
  mine,
  onVote,
  preview = false,
}: {
  attrs: { question: string; options: PollOption[]; multiple: boolean; closed: boolean; endsAt: string | null };
  counts?: Map<string, number>;
  mine?: Set<string>;
  onVote?: (optionId: string) => void;
  preview?: boolean;
}) {
  const deadline = useDeadline(attrs.endsAt);
  // 직접 마감했거나 마감 시간이 지남
  const closed = attrs.closed || deadline.ended;
  const voters = counts?.get('*') ?? 0;
  const options = attrs.options.filter((o) => o.text.trim() || preview);
  const voted = !!mine?.size;
  // 결과(막대 · 비율)는 투표했거나 마감됐을 때
  const showResults = !preview && (voted || closed);
  const top = Math.max(0, ...options.map((o) => counts?.get(o.id) ?? 0));
  // 쓰기 미리보기는 상자 전체가 버튼이라 선택지는 버튼이 아닌 칸으로
  const Opt = preview ? 'div' : 'button';

  return (
    // 글 내용 안이라 글의 목록 · 문단 꾸밈(글머리표 · 여백)이 붙지 않게 div · span 만 씀
    <div className="poll-card rounded-2xl border border-border bg-surface p-4 sm:p-5">
      {/* 위: '투표 · 하나만/여러 개' 작은 줄, 그 아래 질문 — 선택지와 같은 왼쪽 선 */}
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-subtle">
        <span className="grid size-5 place-items-center rounded-md bg-accent-soft text-accent">
          <BarChart3 className="size-3" />
        </span>
        <span>투표</span>
        <span aria-hidden>·</span>
        <span className="font-normal">{attrs.multiple ? '여러 개 고를 수 있어요' : '하나만 고를 수 있어요'}</span>
      </div>
      <div className={cn('mt-2 text-[16px] leading-snug font-semibold break-words', !attrs.question && 'text-text-subtle')}>{attrs.question || '질문을 써 주세요'}</div>

      <div role="list" className="mt-3.5 flex flex-col gap-2">
        {options.map((o) => {
          const n = counts?.get(o.id) ?? 0;
          const pct = voters ? Math.round((n / voters) * 100) : 0;
          const picked = !!mine?.has(o.id);
          const lead = showResults && n > 0 && n === top;
          return (
            <div role="listitem" key={o.id}>
              <Opt
                {...(preview ? {} : { type: 'button' as const, disabled: !onVote || closed, onClick: () => onVote?.(o.id), 'aria-pressed': onVote ? picked : undefined })}
                className={cn(
                  'relative flex min-h-11 w-full items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                  picked ? 'border-accent' : 'border-border',
                  onVote && !closed && !picked && 'hover:border-border-strong',
                  (!onVote || closed) && 'cursor-default',
                )}
              >
                {/* 결과 막대 */}
                <motion.span
                  aria-hidden
                  className={cn('absolute inset-y-0 left-0', picked ? 'bg-accent-soft' : 'bg-surface-2')}
                  initial={false}
                  animate={{ width: showResults ? `${pct}%` : '0%' }}
                  transition={spring.smooth}
                />
                <span
                  className={cn(
                    'relative grid size-[18px] shrink-0 place-items-center border transition-colors',
                    attrs.multiple ? 'rounded-[5px]' : 'rounded-full',
                    picked ? 'border-accent bg-accent text-on-accent' : 'border-border-strong',
                  )}
                >
                  <AnimatePresence initial={false}>
                    {picked && (
                      <motion.span key="c" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={spring.snappy}>
                        <Check className="size-3" strokeWidth={3} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                <span className={cn('relative min-w-0 flex-1 text-[14px] break-words', lead && 'font-semibold', !o.text && 'text-text-subtle')}>{o.text || '선택지'}</span>
                <AnimatePresence initial={false}>
                  {showResults && (
                    <motion.span
                      initial={{ opacity: 0, x: 6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 6 }}
                      transition={spring.snappy}
                      className={cn('relative shrink-0 text-[13px] tabular-nums', lead ? 'font-semibold text-text' : 'text-text-muted')}
                    >
                      <AnimatedNumber value={pct} />%
                    </motion.span>
                  )}
                </AnimatePresence>
              </Opt>
            </div>
          );
        })}
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[12px] text-text-subtle">
        {preview ? (
          '누르면 고칠 수 있어요'
        ) : (
          <>
            <span className="tabular-nums">
              <AnimatedNumber value={voters} />명 참여
            </span>
            {!closed && !voted && onVote && <span>· 투표하면 결과가 보여요</span>}
            {!closed && voted && <span>· 다시 누르면 바꾸거나 취소해요</span>}
          </>
        )}
        <Swap id={closed ? 'closed' : (deadline.left ?? 'open')} inline>
          {closed ? (
            <span className="inline-flex items-center gap-1">
              · <Lock className="size-3" /> 마감됨
            </span>
          ) : deadline.left ? (
            <span className="inline-flex items-center gap-1" title={`${deadline.at} 마감`}>
              · <Clock className="size-3" /> {deadline.left}
            </span>
          ) : (
            <span />
          )}
        </Swap>
      </div>
    </div>
  );
}

/** 고치기: 질문 · 선택지(추가 · 빼기) · 여러 개 고르기 · 마감 */
function PollDialog({
  open,
  onClose,
  attrs,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  attrs: { question: string; options: PollOption[]; multiple: boolean; closed: boolean; endsAt: string | null };
  onSave: (a: Partial<typeof attrs>) => void;
}) {
  const [draft, setDraft] = useState(attrs);
  const qid = useId();
  useEffect(() => {
    if (open) setDraft({ ...attrs, options: attrs.options.length >= 2 ? attrs.options : [...attrs.options, { id: newOptionId(), text: '' }, { id: newOptionId(), text: '' }].slice(0, 2) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const filled = useMemo(() => draft.options.filter((o) => o.text.trim()), [draft.options]);
  const ok = !!draft.question.trim() && filled.length >= 2;
  const setOption = (id: string, text: string) => setDraft((d) => ({ ...d, options: d.options.map((o) => (o.id === id ? { ...o, text } : o)) }));

  return (
    <Dialog open={open} onClose={onClose} title="투표">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          onSave({
            question: draft.question.trim().slice(0, POLL_LIMITS.question),
            options: filled.map((o) => ({ id: o.id, text: o.text.trim().slice(0, POLL_LIMITS.option) })),
            multiple: draft.multiple,
            closed: draft.closed,
            endsAt: draft.endsAt,
          });
          onClose();
        }}
      >
        <label htmlFor={qid} className="flex flex-col gap-1.5 text-[13px] text-text-muted">
          질문
          <input
            id={qid}
            data-autofocus
            value={draft.question}
            maxLength={POLL_LIMITS.question}
            placeholder="무엇을 물어볼까요?"
            onChange={(e) => setDraft({ ...draft, question: e.target.value })}
            className="h-10 rounded-lg border border-border bg-bg px-3 text-[14px] text-text outline-none placeholder:text-text-subtle focus:border-accent"
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-text-muted">선택지</span>
          <ul className="flex flex-col gap-1.5">
            <AnimatePresence initial={false}>
              {draft.options.map((o, i) => (
                <motion.li
                  key={o.id}
                  layout="position"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="flex items-center gap-1.5"
                >
                  <input
                    value={o.text}
                    maxLength={POLL_LIMITS.option}
                    placeholder={`선택지 ${i + 1}`}
                    onChange={(e) => setOption(o.id, e.target.value)}
                    onKeyDown={(e) => {
                      // Enter: 다음 칸 (마지막이면 칸을 더함)
                      if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                      e.preventDefault();
                      const inputs = [...(e.currentTarget.closest('ul')?.querySelectorAll('input') ?? [])];
                      const next = inputs[inputs.indexOf(e.currentTarget) + 1];
                      if (next) next.focus();
                      else if (draft.options.length < POLL_LIMITS.options) setDraft((d) => ({ ...d, options: [...d.options, { id: newOptionId(), text: '' }] }));
                    }}
                    autoFocus={i >= 2 && !o.text}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 text-[14px] text-text outline-none placeholder:text-text-subtle focus:border-accent"
                  />
                  <IconButton
                    aria-label="선택지 빼기"
                    disabled={draft.options.length <= 2}
                    onClick={() => setDraft((d) => ({ ...d, options: d.options.filter((x) => x.id !== o.id) }))}
                    className="size-9 shrink-0 text-text-subtle"
                  >
                    <X className="size-4" />
                  </IconButton>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {draft.options.length < POLL_LIMITS.options && (
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, options: [...d.options, { id: newOptionId(), text: '' }] }))}
              className="inline-flex h-9 items-center gap-1.5 self-start rounded-lg px-2.5 text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              <Plus className="size-4" />
              선택지 더하기
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Checkbox checked={draft.multiple} onChange={(v) => setDraft({ ...draft, multiple: v })}>
            여러 개 고를 수 있게
          </Checkbox>
          <Checkbox checked={draft.closed} onChange={(v) => setDraft({ ...draft, closed: v })}>
            지금 마감 (결과만 보여요)
          </Checkbox>
        </div>

        {/* 마감 시간: 없음 · 1일 · 3일 · 7일 · 직접 */}
        <DeadlineField value={draft.endsAt} onChange={(endsAt) => setDraft({ ...draft, endsAt })} />

        <div className="flex items-center justify-end gap-2">
          {!ok && <span className="mr-auto text-[12px] text-text-subtle">질문과 선택지 2개 이상을 써 주세요</span>}
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button variant="primary" type="submit" disabled={!ok}>
            적용
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type DeadlinePick = 'none' | '1' | '3' | '7' | 'custom';
const DAY = 86_400_000;
/** datetime-local 칸에 넣을 값 (이 기기 시간대) */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** 마감 시간 고르기: 정해진 길이(지금부터) 또는 직접 날짜 · 시각 */
function DeadlineField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [pick, setPick] = useState<DeadlinePick>(value ? 'custom' : 'none');
  const past = !!value && Date.parse(value) <= Date.now();
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] text-text-muted">마감 시간</span>
      <SegmentedControl
        label="마감 시간"
        value={pick}
        onChange={(v) => {
          setPick(v);
          if (v === 'none') onChange(null);
          else if (v === 'custom') onChange(value ?? new Date(Date.now() + DAY).toISOString());
          else onChange(new Date(Date.now() + Number(v) * DAY).toISOString());
        }}
        segments={[
          { value: 'none', label: '없음' },
          { value: '1', label: '1일' },
          { value: '3', label: '3일' },
          { value: '7', label: '7일' },
          { value: 'custom', label: '직접' },
        ]}
      />
      <AnimatePresence initial={false}>
        {value && (
          <motion.div
            key="when"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring.smooth}
            className="overflow-hidden"
          >
            {pick === 'custom' ? (
              <input
                type="datetime-local"
                value={toLocalInput(value)}
                onChange={(e) => {
                  const t = Date.parse(e.target.value);
                  if (Number.isFinite(t)) onChange(new Date(t).toISOString());
                }}
                className={cn(
                  'h-10 w-full rounded-lg border bg-bg px-3 text-[14px] text-text outline-none focus:border-accent',
                  past ? 'border-danger' : 'border-border',
                )}
              />
            ) : null}
            <p className={cn('pt-1.5 text-[12px]', past ? 'text-danger' : 'text-text-subtle')}>
              {past ? '이미 지난 시각이에요. 저장하면 바로 마감돼요.' : `${formatDeadline(Date.parse(value))}에 마감돼요`}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
