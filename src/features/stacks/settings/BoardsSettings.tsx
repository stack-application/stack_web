import { animate, AnimatePresence, motion, Reorder, useDragControls, useMotionValue, type MotionValue } from 'motion/react';
import { ChevronDown, FolderPlus, GripVertical, Lock, MessagesSquare, Plus, Trash2, Users } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { AutoHeight } from '@/components/ui/AutoHeight';
import { Layer } from '@/components/ui/Layer';
import { Tooltip } from '@/components/ui/Tooltip';
import { Chips, Field, TextField } from '@/features/widgets/inspector/fields';
import { PrefixesField } from './PrefixesField';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { IconPicker } from '@/features/icons/IconPicker';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { saveBoards, type Board, type BoardGroup } from '../boards/api';
import type { DraftClass } from './ClassesSettings';
import { Collapse } from '@/components/ui/Collapse';

const norm = (b: Board) =>
  JSON.stringify([
    b.id,
    b.kind,
    b.groupId,
    b.slug,
    b.name.trim(),
    b.description?.trim() || null,
    b.icon,
    b.layout,
    b.readAccess,
    b.writeAccess,
    [...b.readClasses].sort(),
    [...b.writeClasses].sort(),
    (b.prefixes ?? []).map((x) => [x.id, x.name.trim(), x.icon, x.color]),
    !!b.prefixRequired && (b.prefixes ?? []).length > 0,
  ]);

/** 그룹 · 게시판 초안 (순서 포함). 저장 막대에서 한꺼번에 */
export function useBoardsDraft(stackId: string, server: { groups: BoardGroup[]; boards: Board[] } | undefined) {
  const base = useMemo(() => server ?? { groups: [], boards: [] }, [server]);
  const [groups, setGroups] = useState<BoardGroup[]>(base.groups);
  const [boards, setBoards] = useState<Board[]>(base.boards);
  const same = (g: BoardGroup[], b: Board[], to: { groups: BoardGroup[]; boards: Board[] }) =>
    g.length === to.groups.length &&
    g.every((x, i) => x.id === to.groups[i]?.id && x.name.trim() === to.groups[i]?.name) &&
    b.length === to.boards.length &&
    b.every((x, i) => norm(x) === norm(to.boards[i]!));
  const dirty = !same(groups, boards, base);
  // 서버 값이 (처음 불러오거나 다른 관리자가 바꿔) 바뀌면, 내가 아직 손대지 않았을 때만 따라감
  const lastBase = useRef(base);
  useEffect(() => {
    const untouched = same(groups, boards, lastBase.current);
    lastBase.current = base;
    if (untouched) {
      setGroups(base.groups);
      setBoards(base.boards);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const slugs = boards.map((b) => b.slug.trim().toLowerCase());
  const problem = groups.some((g) => !g.name.trim())
    ? '그룹 이름을 입력해 주세요'
    : boards.some((b) => !b.name.trim())
      ? '게시판 이름을 입력해 주세요'
      : boards.some((b) => (b.readAccess === 'classes' && b.readClasses.length === 0) || (b.writeAccess === 'classes' && b.writeClasses.length === 0))
        ? '"특정 클래스" 를 골랐다면 클래스를 하나 이상 골라 주세요'
        : boards.some((b) => (b.prefixes ?? []).some((x) => !x.name.trim()))
          ? '말머리 이름을 입력해 주세요'
          : null;

  const nextSlug = (base: string) => {
    for (let n = boards.length + 1; ; n++) if (!slugs.includes(`${base}-${n}`)) return `${base}-${n}`;
  };

  return {
    label: '게시판 및 채팅방',
    groups,
    boards,
    dirty,
    problem,
    addGroup: () => {
      const id = crypto.randomUUID();
      setGroups((g) => [...g, { id, name: `새 그룹 ${g.length + 1}` }]);
      return id;
    },
    renameGroup: (id: string, name: string) => setGroups((g) => g.map((x) => (x.id === id ? { ...x, name } : x))),
    removeGroup: (id: string) => {
      setGroups((g) => g.filter((x) => x.id !== id));
      setBoards((b) => b.map((x) => (x.groupId === id ? { ...x, groupId: null } : x)));
    },
    setGroupOrder: setGroups,
    /** 새 게시판 · 채팅방 (채팅방은 Stack 사람들끼리 — 처음엔 멤버) */
    addBoard: (groupId: string | null, kind: Board['kind'] = 'posts') => {
      const id = crypto.randomUUID();
      const chat = kind === 'chat';
      const board: Board = {
        id,
        kind,
        groupId,
        slug: nextSlug(chat ? 'chat' : 'board'),
        name: chat ? '새 채팅방' : '새 게시판',
        description: null,
        icon: chat ? 'messages-square' : 'list',
        layout: 'list',
        readAccess: chat ? 'members' : 'everyone',
        writeAccess: 'members',
        readClasses: [],
        writeClasses: [],
        prefixes: [],
        prefixRequired: false,
      };
      setBoards((b) => [...b, board]);
      return id;
    },
    updateBoard: (id: string, patch: Partial<Board>) => setBoards((b) => b.map((x) => (x.id === id ? { ...x, ...patch } : x))),
    removeBoard: (id: string) => setBoards((b) => b.filter((x) => x.id !== id)),
    /** 게시판 옮기기 (그 그룹 안 index 자리에 — 같은 그룹이면 순서만) */
    moveBoard: (id: string, groupId: string | null, index: number) =>
      setBoards((all) => {
        const me = all.find((b) => b.id === id);
        if (!me) return all;
        const rest = all.filter((b) => b.id !== id);
        const moved = { ...me, groupId };
        const inGroup = rest.filter((b) => b.groupId === groupId);
        const at = index < inGroup.length ? rest.indexOf(inGroup[index]!) : inGroup.length ? rest.indexOf(inGroup[inGroup.length - 1]!) + 1 : rest.length;
        rest.splice(at, 0, moved);
        return rest;
      }),
    reset: () => {
      setGroups(base.groups);
      setBoards(base.boards);
    },
    save: () => saveBoards(stackId, groups, boards),
  };
}
export type BoardsDraft = ReturnType<typeof useBoardsDraft>;

/**
 * 게시판 끌기 (그룹 안 · 그룹 사이 모두): 끄는 줄은 맨 위 층에 떠서 마우스를 그대로 따라가고,
 * 목록 속 그 줄의 자리는 실시간으로 옮겨져 다른 줄들이 비켜 준다. 놓으면 그 자리로 내려앉음.
 * (줄을 목록 안에서 끌면 그룹을 넘을 때 줄이 새로 만들어져 깜박여서, 끄는 모습은 위 층에서 그림)
 */
const ROW_H = 46;
type DragState = { board: Board; open: boolean; left: number; width: number; dropping: boolean };
type BoardDnd = { dragging: string | null; start: (e: React.PointerEvent, b: Board) => void };
const BoardDndContext = createContext<BoardDnd>({ dragging: null, start: () => {} });

function useBoardDnd(draft: BoardsDraft, closeIfOpen: (id: string) => void) {
  const [state, setState] = useState<DragState | null>(null);
  const y = useMotionValue(0);
  const latest = useRef(draft);
  latest.current = draft;

  const start = useCallback(
    (e: React.PointerEvent, b: Board) => {
      if (e.button !== 0) return;
      const row = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-board-row]');
      if (!row) return;
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      closeIfOpen(b.id); // 펼쳐져 있으면 접고 끌기
      const rect = row.getBoundingClientRect();
      const grab = Math.min(e.clientY - rect.top, ROW_H - 4);
      y.set(rect.top);
      setState({ board: b, open: false, left: rect.left, width: rect.width, dropping: false });
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';

      let movedAt = 0;
      const onMove = (ev: PointerEvent) => {
        const top = ev.clientY - grab;
        y.set(top);
        if (performance.now() - movedAt < 60) return;
        const me = latest.current.boards.find((x) => x.id === b.id);
        if (!me) return;
        // 마우스가 들어가 있는 그룹 칸 (칸 사이 틈이면 지금 그룹 그대로)
        const zone = [...document.querySelectorAll<HTMLElement>('[data-board-zone]')].find((z) => {
          const r = z.getBoundingClientRect();
          return ev.clientY >= r.top && ev.clientY <= r.bottom;
        });
        const target = zone ? zone.dataset.boardZone || null : me.groupId;
        const list = document.querySelector<HTMLElement>(`[data-board-list="${target ?? ''}"]`);
        if (!list) return;
        // 줄 위치는 애니메이션 중인 모습이 아니라 자리(offsetTop) 기준 → 왔다 갔다 하지 않게
        const listTop = list.getBoundingClientRect().top;
        const center = top + ROW_H / 2;
        const others = [...list.querySelectorAll<HTMLElement>(':scope > [data-board-row]')].filter((r) => r.dataset.boardRow !== b.id);
        const index = others.filter((r) => listTop + r.offsetTop + r.offsetHeight / 2 < center).length;
        const cur = latest.current.boards.filter((x) => x.groupId === target).findIndex((x) => x.id === b.id);
        if (me.groupId === target && cur === index) return;
        movedAt = performance.now();
        latest.current.moveBoard(b.id, target, index);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        document.body.style.removeProperty('user-select');
        document.body.style.removeProperty('cursor');
        setState((s) => s && { ...s, dropping: true });
        // 목록 속 자리로 내려앉기
        requestAnimationFrame(() => {
          const slot = document.querySelector<HTMLElement>(`[data-board-row="${b.id}"]`);
          const list = slot?.parentElement;
          const to = slot && list ? list.getBoundingClientRect().top + slot.offsetTop : y.get();
          void animate(y, to, spring.smooth).then(() => setState(null));
        });
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [closeIfOpen, y],
  );

  const ctx = useMemo<BoardDnd>(() => ({ dragging: state?.board.id ?? null, start }), [state?.board.id, start]);
  return { state, y, ctx };
}

/** 끄는 줄 (맨 위 층) */
function DragLayer({ state, y }: { state: DragState | null; y: MotionValue<number> }) {
  return (
    <Layer>
      <AnimatePresence>
        {state && (
          <motion.div
            key="board-drag"
            className="pointer-events-none fixed z-[80] rounded-xl"
            style={{ top: y, left: state.left, width: state.width }}
            initial={{ scale: 1, boxShadow: '0 0 0 rgb(0 0 0 / 0)' }}
            animate={state.dropping ? { scale: 1, boxShadow: '0 0 0 rgb(0 0 0 / 0)' } : { scale: 1.01, boxShadow: '0 12px 32px rgb(0 0 0 / 0.3)' }}
            exit={{ opacity: 0, transition: { duration: 0 } }}
            transition={spring.smooth}
          >
            <div className="overflow-hidden rounded-xl border border-border-strong bg-bg">
              <RowHeader b={state.board} open={false} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Layer>
  );
}

export function BoardsSettings({ stackSlug, draft, classes, disabled }: { stackSlug: string; draft: BoardsDraft; classes: DraftClass[]; disabled: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const ungrouped = draft.boards.filter((b) => b.groupId === null);
  const empty = draft.groups.length === 0 && draft.boards.length === 0;
  const closeIfOpen = useCallback((id: string) => setOpen((o) => (o === id ? null : o)), []);
  const dnd = useBoardDnd(draft, closeIfOpen);

  return (
    <BoardDndContext.Provider value={dnd.ctx}>
      <div className="flex flex-col gap-3" inert={disabled}>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<FolderPlus className="size-4" />} onClick={() => draft.addGroup()} disabled={draft.groups.length >= 20}>
            새 그룹
          </Button>
          <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setOpen(draft.addBoard(null))} disabled={draft.boards.length >= 100}>
            새 게시판
          </Button>
          <Button
            variant="secondary"
            icon={<MessagesSquare className="size-4" />}
            onClick={() => setOpen(draft.addBoard(null, 'chat'))}
            disabled={draft.boards.length >= 100}
          >
            새 채팅방
          </Button>
        </div>

        <AnimatePresence initial={false} mode="popLayout">
          {empty && (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-12 text-center"
            >
              <p className="text-[15px] font-semibold">아직 게시판이 없어요</p>
              <p className="mt-1 text-sm text-text-muted">그룹(예: 공지, 커뮤니티)을 만들고 그 안에 게시판을 넣어 보세요.</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 그룹이 있으면 늘 보여서, 그룹에서 빼고 싶을 때 여기로 끌어 놓을 수 있음 */}
        {(ungrouped.length > 0 || draft.groups.length > 0) && (
          <GroupCard title="그룹 없음" muted>
            <ZoneBody empty={ungrouped.length === 0} hint="그룹에 넣지 않을 게시판은 여기로 끌어 놓아요">
              <BoardList groupId={null} boards={ungrouped} draft={draft} classes={classes} stackSlug={stackSlug} open={open} setOpen={setOpen} />
            </ZoneBody>
          </GroupCard>
        )}

        <Reorder.Group axis="y" values={draft.groups} onReorder={draft.setGroupOrder} className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {draft.groups.map((g) => (
              <GroupItem key={g.id} g={g} draft={draft} classes={classes} stackSlug={stackSlug} open={open} setOpen={setOpen} />
            ))}
          </AnimatePresence>
        </Reorder.Group>
      </div>
      <DragLayer state={dnd.state} y={dnd.y} />
    </BoardDndContext.Provider>
  );
}

/** 빈 칸 안내 ↔ 게시판 목록 (안내는 흐려지며 사라지고 나타남 · 높이는 칸이 부드럽게) */
function ZoneBody({ empty, hint, children }: { empty: boolean; hint: string; children: React.ReactNode }) {
  // 칸 높이는 실제 높이로 부드럽게 (늘리기 변형이면 그룹 이름 글자까지 납작해짐)
  return (
    <AutoHeight className="relative">
      <AnimatePresence initial={false} mode="popLayout">
        {empty && (
          <motion.p
            key="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={spring.smooth}
            className="rounded-xl border border-dashed border-border px-4 py-4 text-center text-[13px] text-text-subtle"
          >
            {hint}
          </motion.p>
        )}
      </AnimatePresence>
      {children}
    </AutoHeight>
  );
}

function GroupCard({ title, muted, children }: { title: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <section data-board-zone="" className="rounded-2xl border border-border bg-surface p-4">
      <p className={cn('mb-2 px-1 text-[13px] font-semibold', muted && 'text-text-subtle')}>{title}</p>
      {children}
    </section>
  );
}

function GroupItem({
  g,
  draft,
  classes,
  stackSlug,
  open,
  setOpen,
}: {
  g: BoardGroup;
  draft: BoardsDraft;
  classes: DraftClass[];
  stackSlug: string;
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const controls = useDragControls();
  const boards = draft.boards.filter((b) => b.groupId === g.id);
  return (
    <Reorder.Item
      value={g}
      // 위치만 애니메이션 (크기는 안쪽 AutoHeight 가 실제 높이로)
      layout="position"
      dragListener={false}
      dragControls={controls}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={spring.smooth}
      whileDrag={{ scale: 1.01, boxShadow: '0 16px 40px rgb(0 0 0 / 0.3)', zIndex: 10 }}
      data-board-zone={g.id}
      className="list-none rounded-2xl border border-border bg-surface p-4"
    >
      <div className="mb-2 flex items-center gap-2">
        <span
          onPointerDown={(e) => controls.start(e)}
          aria-label="끌어서 그룹 순서 바꾸기"
          className="grid size-7 cursor-grab touch-none place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </span>
        <input
          value={g.name}
          maxLength={30}
          aria-label="그룹 이름"
          onChange={(e) => draft.renameGroup(g.id, e.target.value.replace(/[\u0000-\u001f\u007f]/g, ''))}
          className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[14px] font-semibold outline-none transition-colors hover:bg-surface-2 focus:bg-bg focus:ring-1 focus:ring-accent"
        />
        <Tooltip label="이 그룹에 게시판 추가" side="top">
          <button
            type="button"
            aria-label="이 그룹에 게시판 추가"
            onClick={() => setOpen(draft.addBoard(g.id))}
            className="grid size-7 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <Plus className="size-4" />
          </button>
        </Tooltip>
        <Tooltip label="그룹 삭제 (게시판은 그룹 없음으로)" side="top">
          <button
            type="button"
            aria-label="그룹 삭제"
            onClick={() => draft.removeGroup(g.id)}
            className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] hover:text-danger"
          >
            <Trash2 className="size-3.5" />
          </button>
        </Tooltip>
      </div>
      <ZoneBody empty={boards.length === 0} hint="+ 를 누르거나 게시판을 여기로 끌어 놓아요">
        <BoardList groupId={g.id} boards={boards} draft={draft} classes={classes} stackSlug={stackSlug} open={open} setOpen={setOpen} />
      </ZoneBody>
    </Reorder.Item>
  );
}

function BoardList({
  groupId,
  boards,
  draft,
  classes,
  stackSlug,
  open,
  setOpen,
}: {
  groupId: string | null;
  boards: Board[];
  draft: BoardsDraft;
  classes: DraftClass[];
  stackSlug: string;
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  return (
    <ul data-board-list={groupId ?? ''} className="relative flex flex-col gap-1.5">
      <AnimatePresence initial={false}>
        {boards.map((b) => (
          <BoardRow
            key={b.id}
            b={b}
            draft={draft}
            classes={classes}
            stackSlug={stackSlug}
            open={open === b.id}
            onToggle={() => setOpen(open === b.id ? null : b.id)}
          />
        ))}
      </AnimatePresence>
    </ul>
  );
}

function BoardRow({
  b,
  draft,
  classes,
  stackSlug,
  open,
  onToggle,
}: {
  b: Board;
  draft: BoardsDraft;
  classes: DraftClass[];
  stackSlug: string;
  open: boolean;
  onToggle: () => void;
}) {
  const dnd = useContext(BoardDndContext);
  const dragging = dnd.dragging === b.id;
  // 끄는 중엔 맨 위 층에 그린 줄이 대신 보이고, 여기는 자리만 차지 (다른 그룹으로 넘어가도 그냥 나타남)
  const [moved] = useState(() => dnd.dragging === b.id);
  return (
    <motion.li
      // 위치만 (크기 변화는 안쪽 펼치기 · 말머리 추가가 실제 높이로 — 늘이기 변형이면 글자가 찌그러짐)
      layout="position"
      data-board-row={b.id}
      initial={moved ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={dragging ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0 }}
      transition={spring.smooth}
      className="list-none"
    >
      <div
        className={cn('overflow-hidden rounded-xl border bg-bg transition-colors', open ? 'border-border-strong' : 'border-border', dragging && 'opacity-0')}
      >
        <RowHeader b={b} open={open} onToggle={onToggle} onGrab={(e) => dnd.start(e, b)} onRemove={() => draft.removeBoard(b.id)} />
        <AnimatePresence initial={false}>
          {open && (
            <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
              <BoardEditor b={b} draft={draft} classes={classes} stackSlug={stackSlug} />
            </Collapse>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
}

/** 게시판 줄의 머리 (목록 · 끄는 줄 같이 씀) */
function RowHeader({
  b,
  open,
  onToggle,
  onGrab,
  onRemove,
}: {
  b: Board;
  open: boolean;
  onToggle?: () => void;
  onGrab?: (e: React.PointerEvent) => void;
  onRemove?: () => void;
}) {
  return (
    // 줄 어디를 눌러도 펼치기 · 접기 (손잡이 · 삭제 제외)
    <div
      onClick={(e) => onToggle && !(e.target as HTMLElement).closest('[data-no-toggle]') && onToggle()}
      className="flex cursor-pointer items-center gap-2 px-2.5 py-2"
    >
      <span
        data-no-toggle
        onPointerDown={onGrab}
        aria-label="끌어서 순서 바꾸기"
        className="grid size-7 cursor-grab touch-none place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </span>
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-text-muted">
        <NamedIcon name={b.icon} className="size-4" />
      </span>
      <button type="button" tabIndex={onToggle ? undefined : -1} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="truncate text-[14px] font-medium">{b.name || '이름 없음'}</span>
        {b.kind === 'chat' && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
            <MessagesSquare className="size-2.5" />
            채팅방
          </span>
        )}
        {b.readAccess !== 'everyone' && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-text-muted">
            {b.readAccess === 'members' ? <Users className="size-2.5" /> : <Lock className="size-2.5" />}
            {b.readAccess === 'members' ? '멤버만' : b.readAccess === 'managers' ? '관리자만' : '클래스만'}
          </span>
        )}
      </button>
      <button
        type="button"
        tabIndex={onToggle ? undefined : -1}
        aria-expanded={open}
        aria-label={open ? `${b.name} 접기` : `${b.name} 펼치기`}
        className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
      >
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring.snappy} className="grid place-items-center">
          <ChevronDown className="size-4" />
        </motion.span>
      </button>
      <Tooltip label="삭제" side="top">
        <button
          type="button"
          tabIndex={onRemove ? undefined : -1}
          data-no-toggle
          aria-label={`${b.name} 삭제`}
          onClick={onRemove}
          className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--c-danger)_14%,transparent)] hover:text-danger"
        >
          <Trash2 className="size-3.5" />
        </button>
      </Tooltip>
    </div>
  );
}

function BoardEditor({ b, draft, classes }: { b: Board; draft: BoardsDraft; classes: DraftClass[]; stackSlug: string }) {
  const set = (patch: Partial<Board>) => draft.updateBoard(b.id, patch);
  const chat = b.kind === 'chat';
  return (
    <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
      <Field label="이름" value={<span className="text-[11px] font-normal text-text-subtle">{[...b.name].length}/30</span>}>
        <TextField
          label={chat ? '채팅방 이름' : '게시판 이름'}
          value={b.name}
          maxLength={30}
          onChange={(name) => set({ name: name.replace(/[\u0000-\u001f\u007f]/g, '') })}
        />
      </Field>
      <Field label="설명 (선택)">
        <TextField
          label={chat ? '채팅방 설명' : '게시판 설명'}
          value={b.description ?? ''}
          maxLength={200}
          placeholder={chat ? '이 채팅방에서 어떤 이야기를 나누는지 한 줄로' : '이 게시판이 어떤 곳인지 한 줄로'}
          onChange={(v) => set({ description: v.replace(/[\u0000-\u001f\u007f]/g, '') })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="아이콘">
          <IconPicker value={b.icon} onChange={(icon) => set({ icon })} label={chat ? '채팅방 아이콘' : '게시판 아이콘'} />
        </Field>
        {!chat && (
          <Field label="보기 형태">
            <Chips
              label="보기 형태"
              cols={3}
              value={b.layout}
              onChange={(layout) => set({ layout })}
              options={[
                { id: 'list', label: '목록' },
                { id: 'gallery', label: '갤러리' },
                { id: 'feed', label: '피드' },
              ]}
            />
          </Field>
        )}
      </div>
      <AccessField
        label="읽기"
        value={b.readAccess}
        onChange={(readAccess) => set({ readAccess })}
        // 채팅방은 Stack 사람들끼리 (누구나 없음)
        options={[
          ...(chat ? [] : [{ id: 'everyone' as const, label: '누구나' }]),
          { id: 'members', label: '멤버' },
          { id: 'classes', label: '특정 클래스' },
          { id: 'managers', label: '관리자만' },
        ]}
        classes={classes}
        selected={b.readClasses}
        onClasses={(readClasses) => set({ readClasses })}
      />
      <AccessField
        label="쓰기"
        value={b.writeAccess}
        onChange={(writeAccess) => set({ writeAccess })}
        options={[
          { id: 'members', label: '멤버' },
          { id: 'classes', label: '특정 클래스' },
          { id: 'managers', label: '관리자만' },
        ]}
        classes={classes}
        selected={b.writeClasses}
        onClasses={(writeClasses) => set({ writeClasses })}
      />
      {!chat && <PrefixesField b={b} set={set} />}
      <p className="text-[11px] leading-relaxed text-text-subtle">
        소유자 · 운영진은 언제나 읽고 쓸 수 있어요. "관리자만" 은 게시판 관리 권한이 있는 사람이에요. 읽을 수 없는 사람에게는 {chat ? '채팅방' : '게시판'}이
        목록에도 보이지 않아요.
        {chat && ' 쓰기 권한이 없으면 대화를 볼 수만 있어요.'}
      </p>
    </div>
  );
}

function AccessField<T extends string>({
  label,
  value,
  onChange,
  options,
  classes,
  selected,
  onClasses,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string }[];
  classes: DraftClass[];
  selected: string[];
  onClasses: (ids: string[]) => void;
}) {
  return (
    <Field label={`${label} 권한`}>
      <Chips label={`${label} 권한`} cols={3} value={value} onChange={onChange} options={options} />
      <AnimatePresence initial={false}>
        {value === 'classes' && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <div className="flex flex-wrap gap-1.5 pt-2">
              {classes.length === 0 ? (
                <p className="text-[12px] text-text-subtle">먼저 클래스 메뉴에서 클래스를 만들어 주세요.</p>
              ) : (
                classes.map((c) => {
                  const on = selected.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onClasses(on ? selected.filter((x) => x !== c.id) : [...selected, c.id])}
                      className={cn(
                        'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors',
                        on
                          ? 'border-transparent bg-surface-2 font-medium text-text ring-1 ring-border-strong'
                          : 'border-border text-text-muted hover:text-text',
                      )}
                    >
                      <span className="size-2 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </button>
                  );
                })
              )}
            </div>
          </Collapse>
        )}
      </AnimatePresence>
    </Field>
  );
}
