import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react';
import { ChevronDown, GripVertical, Layers, Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { Tooltip } from '@/components/ui/Tooltip';
import { Switch } from '@/features/widgets/inspector/fields';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { STACK_COLORS } from '../api';
import { PERMISSIONS, saveClasses, type MyStatus, type Permission, type StackClass } from '../members/api';
import { Collapse } from '@/components/ui/Collapse';

export interface DraftClass {
  id: string;
  name: string;
  color: string;
  permissions: Permission[];
  hoist: boolean;
}

const norm = (c: DraftClass) => [c.id, c.name.trim(), c.color.toUpperCase(), [...c.permissions].sort().join(','), c.hoist].join('|');
const fromServer = (list: StackClass[]): DraftClass[] =>
  list.map((c) => ({ id: c.id, name: c.name, color: c.color.toUpperCase(), permissions: c.permissions, hoist: c.hoist }));

/**
 * 클래스 목록 초안 (위 → 아래 = 높은 → 낮은). 저장 막대에서 한꺼번에.
 * 운영진이 아니면 내 최고 클래스 이상은 잠김(맨 위 고정), 내게 없는 권한은 줄 수 없음
 */
export function useClassesDraft(stackId: string, server: StackClass[] | undefined, status: MyStatus | null | undefined) {
  const [list, setList] = useState<DraftClass[]>(() => fromServer(server ?? []));
  const base = useMemo(() => fromServer(server ?? []), [server]);
  const same = (a: DraftClass[], b: DraftClass[]) => a.length === b.length && a.every((c, i) => norm(c) === norm(b[i]!));
  const dirty = !same(list, base);
  // 서버 값이 (처음 불러오거나 다른 운영진이 바꿔) 바뀌면, 내가 아직 손대지 않았을 때만 따라감
  const lastBase = useRef(base);
  useEffect(() => {
    const untouched = same(list, lastBase.current);
    lastBase.current = base;
    if (untouched) setList(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const admin = status?.role === 'owner' || status?.role === 'admin';
  const rank = status?.rank ?? 0;
  const myPerms = status?.permissions ?? [];
  /** 잠긴(보호) 클래스 id: 서버 기준 내 최고 클래스 이상 */
  const locked = new Set(admin ? [] : (server ?? []).filter((c) => c.position >= rank).map((c) => c.id));

  const names = list.map((c) => c.name.trim().toLowerCase());
  const problem = list.some((c) => !c.name.trim())
    ? '클래스 이름을 입력해 주세요'
    : names.some((n, i) => names.indexOf(n) !== i)
      ? '같은 이름의 클래스가 있어요'
      : list.length > 30
        ? '클래스는 30개까지예요'
        : null;

  return {
    label: '클래스',
    list,
    admin,
    myPerms,
    locked,
    dirty,
    problem,
    setOrder: (movable: DraftClass[]) => setList((cur) => [...cur.filter((c) => locked.has(c.id)), ...movable]),
    update: (id: string, patch: Partial<DraftClass>) => setList((cur) => cur.map((c) => (c.id === id ? { ...c, ...patch } : c))),
    remove: (id: string) => setList((cur) => cur.filter((c) => c.id !== id)),
    add: () => {
      const id = crypto.randomUUID();
      const n = list.length + 1;
      setList((cur) => [...cur, { id, name: `새 클래스 ${n}`, color: STACK_COLORS[n % STACK_COLORS.length]!, permissions: [], hoist: false }]);
      return id;
    },
    reset: () => setList(base),
    save: () =>
      saveClasses(
        stackId,
        list.map((c) => ({ ...c, name: c.name.trim(), color: c.color.slice(0, 7).toUpperCase() })),
      ),
  };
}
export type ClassesDraft = ReturnType<typeof useClassesDraft>;

export function ClassesSettings({ draft, disabled }: { draft: ClassesDraft; disabled: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const pinned = draft.list.filter((c) => draft.locked.has(c.id));
  const movable = draft.list.filter((c) => !draft.locked.has(c.id));

  return (
    <div className="flex flex-col gap-3" inert={disabled}>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">클래스 목록</h2>
            <p className="mt-0.5 text-sm text-text-muted">
              위에 있을수록 높은 클래스예요. 손잡이를 끌어 순서를 바꿔요. 소유자 · 운영진은 모든 클래스보다 위예요.
            </p>
          </div>
          <Button
            variant="secondary"
            className="shrink-0"
            icon={<Plus className="size-4" />}
            onClick={() => setOpen(draft.add())}
            disabled={draft.list.length >= 30}
          >
            새 클래스
          </Button>
        </div>

        <div className="mt-4">
          {draft.list.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-center rounded-xl border border-dashed border-border-strong px-6 py-10 text-center"
            >
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                <Layers className="size-5" />
              </span>
              <p className="mt-3 text-[14px] font-medium">아직 클래스가 없어요</p>
              <p className="mt-1 text-[13px] text-text-muted">이름과 색이 있는 클래스를 만들어 멤버에게 주고, 필요한 권한을 나눠 줄 수 있어요.</p>
            </motion.div>
          ) : (
            <>
              {pinned.length > 0 && (
                <ul className="mb-1.5 flex flex-col gap-1.5">
                  {pinned.map((c) => (
                    <ClassRow key={c.id} c={c} draft={draft} locked open={false} onToggle={() => {}} />
                  ))}
                </ul>
              )}
              <Reorder.Group axis="y" values={movable} onReorder={draft.setOrder} className="flex flex-col gap-1.5">
                <AnimatePresence initial={false}>
                  {movable.map((c) => (
                    <ClassRow key={c.id} c={c} draft={draft} locked={false} open={open === c.id} onToggle={() => setOpen((o) => (o === c.id ? null : c.id))} />
                  ))}
                </AnimatePresence>
              </Reorder.Group>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function ClassRow({ c, draft, locked, open, onToggle }: { c: DraftClass; draft: ClassesDraft; locked: boolean; open: boolean; onToggle: () => void }) {
  const controls = useDragControls();
  const body = (
    <div className={cn('overflow-hidden rounded-xl border bg-bg transition-colors', open ? 'border-border-strong' : 'border-border')}>
      {/* 줄 어디를 눌러도 펼치기 · 접기 (손잡이 · 삭제 제외) */}
      <div
        onClick={(e) => !(e.target as HTMLElement).closest('[data-no-toggle]') && !locked && onToggle()}
        className={cn('flex items-center gap-2 px-2.5 py-2', !locked && 'cursor-pointer')}
      >
        {locked ? (
          <Tooltip label="내 클래스 이상은 바꿀 수 없어요" side="top">
            <span className="grid size-7 place-items-center text-text-subtle">
              <Lock className="size-3.5" />
            </span>
          </Tooltip>
        ) : (
          <span
            data-no-toggle
            onPointerDown={(e) => controls.start(e)}
            aria-label="끌어서 순서 바꾸기"
            className="grid size-7 cursor-grab touch-none place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </span>
        )}
        <span className="size-3 shrink-0 rounded-full" style={{ background: c.color }} />
        <button type="button" className={cn('flex min-w-0 flex-1 items-center gap-2 text-left', locked && 'cursor-default')}>
          <span className="truncate text-[14px] font-medium" style={{ color: c.color }}>
            {c.name || '이름 없음'}
          </span>
          <span className="shrink-0 text-[11px] text-text-subtle">{c.permissions.length ? `권한 ${c.permissions.length}개` : '권한 없음'}</span>
          {c.hoist && <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-text-muted">따로 보이기</span>}
        </button>
        {!locked && (
          <>
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? `${c.name} 접기` : `${c.name} 펼치기`}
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
                aria-label={`${c.name} 삭제`}
                onClick={() => draft.remove(c.id)}
                className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] hover:text-danger"
              >
                <Trash2 className="size-3.5" />
              </button>
            </Tooltip>
          </>
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && !locked && (
          <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
            <ClassEditor c={c} draft={draft} />
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  );
  if (locked) return <li>{body}</li>;
  return (
    <Reorder.Item
      value={c}
      dragListener={false}
      dragControls={controls}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={spring.smooth}
      className="list-none"
      whileDrag={{ scale: 1.01, boxShadow: '0 12px 32px rgb(0 0 0 / 0.3)', zIndex: 10 }}
    >
      {body}
    </Reorder.Item>
  );
}

function ClassEditor({ c, draft }: { c: DraftClass; draft: ClassesDraft }) {
  const len = [...c.name].length;
  return (
    <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[13px]">
            <label className="text-text-muted">이름</label>
            <span className={cn('text-xs tabular-nums', len > 24 ? 'text-danger' : 'text-text-subtle')}>{len}/24</span>
          </div>
          <input
            value={c.name}
            maxLength={30}
            onChange={(e) => draft.update(c.id, { name: e.target.value.replace(/[\u0000-\u001f\u007f]/g, '') })}
            className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-[14px] outline-none transition-colors focus:border-accent"
          />
        </div>
        <div>
          <p className="mb-1.5 text-[13px] text-text-muted">색</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {STACK_COLORS.slice(0, 8).map((col) => (
              <button
                key={col}
                type="button"
                aria-label={`색 ${col}`}
                onClick={() => draft.update(c.id, { color: col })}
                className="relative size-6 rounded-full"
                style={{ background: col }}
              >
                {c.color.toUpperCase() === col && (
                  <motion.span
                    layoutId={`class-color-${c.id}`}
                    className="absolute -inset-[3px] rounded-full border-2 border-text"
                    transition={spring.snappy}
                  />
                )}
              </button>
            ))}
            <ColorPicker
              value={c.color}
              onChange={(col) => draft.update(c.id, { color: col.slice(0, 7).toUpperCase() })}
              label="클래스 색"
              className="size-6 rounded-full"
            />
          </div>
        </div>
      </div>
      <Switch label="멤버 목록에서 따로 묶어 보이기" checked={c.hoist} onChange={(hoist) => draft.update(c.id, { hoist })} />
      <div>
        <p className="mb-2 text-[13px] font-medium">권한</p>
        <ul className="flex flex-col gap-2.5">
          {PERMISSIONS.map((p) => {
            const can = draft.admin || draft.myPerms.includes(p.key);
            const on = c.permissions.includes(p.key);
            return (
              <li key={p.key}>
                <Switch
                  label={
                    <>
                      {p.label}
                      {!can && <Lock className="size-3 text-text-subtle" aria-label="내게 없는 권한" />}
                    </>
                  }
                  description={p.desc}
                  disabled={!can}
                  checked={on}
                  onChange={(v) => draft.update(c.id, { permissions: v ? [...c.permissions, p.key] : c.permissions.filter((x) => x !== p.key) })}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
