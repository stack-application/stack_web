import { AnimatePresence } from 'motion/react';
import { CalendarDays, ChevronsUp, FileText, Footprints, Lock, MessageSquare, Plus, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Collapse } from '@/components/ui/Collapse';
import { Button } from '@/components/ui/Button';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { Switch } from '@/features/widgets/inspector/fields';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import type { MyStatus, StackClass } from '../members/api';
import { PROMOTION_LIMITS, ruleConditions, savePromotionRules, type PromotionField, type PromotionRule } from '../members/promotions';
import type { DraftClass } from './ClassesSettings';

const norm = (list: PromotionRule[]) =>
  [...list]
    .sort((a, b) => a.classId.localeCompare(b.classId))
    .map((r) => [r.classId, r.minDays, r.minVisits, r.minPosts, r.minComments, r.replaceLower].join(':'))
    .join('|');

/**
 * 자동 등업 규칙 초안 (저장 막대에서 클래스 다음에 저장).
 * classes: 클래스 초안 (지운 클래스의 규칙은 서버에서도 함께 지워지므로 빼고 봄)
 * 운영진이 아니면 내 최고 클래스 이상을 주는 규칙은 잠김
 */
export function usePromotionsDraft(
  stackId: string,
  server: PromotionRule[] | undefined,
  classes: DraftClass[],
  serverClasses: StackClass[] | undefined,
  status: MyStatus | null | undefined,
) {
  const base = useMemo(() => server ?? [], [server]);
  const [rules, setRules] = useState<PromotionRule[]>(base);
  // 서버 값이 바뀌면 (처음 불러오기 · 다른 운영진) 내가 손대지 않았을 때만 따라감
  const lastBase = useRef(base);
  useEffect(() => {
    const untouched = norm(rules) === norm(lastBase.current);
    lastBase.current = base;
    if (untouched) setRules(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const alive = (list: PromotionRule[]) => list.filter((r) => classes.some((c) => c.id === r.classId));
  const live = alive(rules);
  const dirty = norm(live) !== norm(alive(base));

  const admin = status?.role === 'owner' || status?.role === 'admin';
  const rank = status?.rank ?? 0;
  const locked = new Set(admin ? [] : (serverClasses ?? []).filter((c) => c.position >= rank).map((c) => c.id));

  return {
    label: '자동 등업',
    rules: live,
    locked,
    dirty,
    // 운영 권한이 있는 클래스를 조건 없이 주면 멤버 모두가 그 권한을 받음 → 막음
    problem: live.some((r) => !ruleConditions(r) && (classes.find((c) => c.id === r.classId)?.permissions.length ?? 0) > 0)
      ? '운영 권한이 있는 클래스의 등업에는 조건을 하나 이상 넣어 주세요'
      : null,
    add: (classId: string) => setRules((cur) => [...cur, { classId, minDays: 0, minVisits: 0, minPosts: 0, minComments: 0, replaceLower: true }]),
    update: (classId: string, patch: Partial<PromotionRule>) => setRules((cur) => cur.map((r) => (r.classId === classId ? { ...r, ...patch } : r))),
    remove: (classId: string) => setRules((cur) => cur.filter((r) => r.classId !== classId)),
    reset: () => setRules(base),
    save: async () => {
      const n = await savePromotionRules(stackId, live);
      if (n > 0) toast(`조건을 채운 멤버 ${n}명이 등업했어요`, 'success');
    },
  };
}
export type PromotionsDraft = ReturnType<typeof usePromotionsDraft>;

const FIELDS: { key: PromotionField; label: string; unit: string; icon: LucideIcon }[] = [
  { key: 'minDays', label: '가입한 지', unit: '일', icon: CalendarDays },
  { key: 'minVisits', label: '방문한 날', unit: '일', icon: Footprints },
  { key: 'minPosts', label: '쓴 글', unit: '개', icon: FileText },
  { key: 'minComments', label: '쓴 댓글', unit: '개', icon: MessageSquare },
];

export function PromotionSettings({
  draft,
  classes,
  slug,
  disabled,
}: {
  draft: PromotionsDraft;
  /** 클래스 초안 (높은 → 낮은) */
  classes: DraftClass[];
  slug: string;
  disabled: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  // 낮은 클래스부터 (등업 순서대로)
  const order = (id: string) => -classes.findIndex((c) => c.id === id);
  const rules = [...draft.rules].sort((a, b) => order(a.classId) - order(b.classId));
  const free = [...classes].reverse().filter((c) => !draft.locked.has(c.id) && !draft.rules.some((r) => r.classId === c.id));

  return (
    <div className="flex flex-col gap-3" inert={disabled}>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">등업 규칙</h2>
            <p className="mt-0.5 text-sm text-text-muted">
              조건을 모두 채운 멤버에게 클래스를 저절로 줘요. 한 번 받은 클래스는 운영진이 빼도 다시 들어가지 않아요.
            </p>
          </div>
          {classes.length > 0 && (
            <div ref={anchor} className="shrink-0">
              <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setMenu((o) => !o)} disabled={free.length === 0}>
                규칙 추가
              </Button>
            </div>
          )}
          <Menu open={menu} onClose={() => setMenu(false)} anchor={anchor} placement="bottom-end" width={220} label="등업할 클래스 고르기">
            {free.map((c) => (
              <MenuItem
                key={c.id}
                icon={<span className="size-2.5 rounded-full" style={{ background: c.color }} />}
                onSelect={() => {
                  draft.add(c.id);
                  setMenu(false);
                }}
              >
                <span style={{ color: c.color }}>{c.name || '이름 없음'}</span>
              </MenuItem>
            ))}
          </Menu>
        </div>

        {/* 규칙이 생기고 빠질 때: 그 칸의 높이가 0 ↔ 제 높이로 움직이며 아래가 따라옴 (간격도 칸 안 여백이라 함께 접힘) */}
        <div className="mt-4">
          <AnimatePresence initial={false}>
            {rules.length === 0 && (
              <Collapse
                key="empty"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={spring.smooth}
              >
                {classes.length === 0 ? (
                  <Empty>
                    먼저{' '}
                    <Link to={`/s/${slug}/settings/classes`} className="font-medium text-accent underline-offset-2 hover:underline">
                      클래스
                    </Link>
                    를 만들어 주세요. 등업은 클래스를 주는 방식이에요.
                  </Empty>
                ) : (
                  <Empty>‘규칙 추가’를 눌러 어떤 클래스를 어떤 조건에 줄지 정해요.</Empty>
                )}
              </Collapse>
            )}
            {rules.map((r, i) => {
              const c = classes.find((x) => x.id === r.classId)!;
              return (
                <Collapse
                  key={r.classId}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={spring.smooth}
                >
                  <div className={i < rules.length - 1 ? 'pb-2' : ''}>
                    <RuleCard rule={r} cls={c} step={i + 1} powerful={c.permissions.length > 0} locked={draft.locked.has(r.classId)} draft={draft} />
                  </div>
                </Collapse>
              );
            })}
            {rules.length > 0 && (
              <Collapse
                key="hint"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={spring.smooth}
              >
                <p className="pt-3 text-[12px] leading-relaxed text-text-subtle">
                  비워 둔 조건은 보지 않아요. 모두 비우면 가입하자마자 받아요. 방문은 하루에 한 번만 세요. 조건은 글 · 댓글을 쓸 때, Stack 에 들어올 때
                  확인하고, 규칙을 저장하면 지금 멤버도 바로 확인해요.
                </p>
              </Collapse>
            )}
          </AnimatePresence>
        </div>
      </section>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-border-strong px-6 py-10 text-center">
      <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
        <ChevronsUp className="size-5" />
      </span>
      <p className="mt-3 text-[13px] text-text-muted">{children}</p>
    </div>
  );
}

function RuleCard({
  rule,
  cls,
  step,
  powerful,
  locked,
  draft,
}: {
  rule: PromotionRule;
  cls: DraftClass;
  step: number;
  powerful: boolean;
  locked: boolean;
  draft: PromotionsDraft;
}) {
  const summary = ruleConditions(rule);
  return (
    <div className="rounded-xl border border-border bg-bg">
      <div className="flex items-center gap-2.5 px-3.5 pt-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-semibold text-text-muted tabular-nums">{step}</span>
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: cls.color }} />
        <span className="min-w-0 truncate text-[14px] font-semibold" style={{ color: cls.color }}>
          {cls.name || '이름 없음'}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-text-subtle">{summary ? `${summary} 이상` : '가입하면 바로'}</span>
        {locked ? (
          <Tooltip label="내 클래스 이상은 바꿀 수 없어요" side="top">
            <span className="grid size-7 place-items-center text-text-subtle">
              <Lock className="size-3.5" />
            </span>
          </Tooltip>
        ) : (
          <Tooltip label="규칙 지우기" side="top">
            <button
              type="button"
              aria-label={`${cls.name} 등업 규칙 지우기`}
              onClick={() => draft.remove(rule.classId)}
              className="grid size-7 shrink-0 place-items-center rounded-md text-text-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] hover:text-danger"
            >
              <Trash2 className="size-3.5" />
            </button>
          </Tooltip>
        )}
      </div>
      <div className="px-3.5 pt-3 pb-3.5" inert={locked}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FIELDS.map((f) => (
            <CountField
              key={f.key}
              icon={f.icon}
              label={f.label}
              unit={f.unit}
              value={rule[f.key]}
              max={PROMOTION_LIMITS[f.key]}
              onChange={(v) => draft.update(rule.classId, { [f.key]: v })}
            />
          ))}
        </div>
        {/* 첫 단계가 바뀌면(앞에 규칙이 생기거나 빠지면) 스위치가 접히고 펼쳐짐 */}
        <AnimatePresence initial={false}>
          {step > 1 && (
            <Collapse
              key="replace"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={spring.smooth}
            >
              <div className="pt-3.5">
                <Switch
                  label="아래 단계 클래스는 빼기"
                  description="이 클래스가 되면, 등업 규칙이 있는 더 낮은 클래스는 빠져요"
                  checked={rule.replaceLower}
                  onChange={(replaceLower) => draft.update(rule.classId, { replaceLower })}
                />
              </div>
            </Collapse>
          )}
        </AnimatePresence>
        {powerful && (
          <p className="mt-3.5 flex items-start gap-1.5 rounded-lg bg-[color-mix(in_srgb,var(--c-warning)_12%,transparent)] px-2.5 py-2 text-[12px] leading-snug text-warning">
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
            운영 권한이 있는 클래스예요. 조건만 채우면 누구나 이 권한을 받아요.
          </p>
        )}
      </div>
    </div>
  );
}

function CountField({
  icon: Icon,
  label,
  unit,
  value,
  max,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  unit: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-1 text-[12px] text-text-muted">
        <Icon className="size-3.5 text-text-subtle" />
        {label}
      </span>
      <span
        className={cn(
          'flex h-9 items-center gap-1 rounded-lg border bg-surface px-2.5 transition-colors focus-within:border-accent',
          value > 0 ? 'border-border-strong' : 'border-border',
        )}
      >
        <input
          inputMode="numeric"
          value={value > 0 ? String(value) : ''}
          placeholder="0"
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
            onChange(Math.min(max, Number(digits || 0)));
          }}
          className="min-w-0 flex-1 bg-transparent text-[14px] tabular-nums outline-none placeholder:text-text-subtle"
        />
        <span className="shrink-0 text-[12px] text-text-subtle">{unit} 이상</span>
      </span>
    </label>
  );
}
