import { useQueryClient } from '@tanstack/react-query';
import { profileHref } from '@/features/profile/publicProfile';
import { Link } from 'react-router';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Ban as BanIcon, Check, ChevronDown, Crown, MoreHorizontal, Search, ShieldCheck, ShieldOff, Tags, UserMinus, UserX, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { AutoHeight } from '@/components/ui/AutoHeight';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu';
import { Select } from '@/components/ui/Select';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { useUserId } from '@/features/auth/session';
import { formatDay } from '@/features/widgets/profile/profileConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import {
  banUser,
  kickMember,
  refreshMembers,
  reviewJoinRequest,
  ROLE_NAME,
  setMemberAdmin,
  setMemberClasses,
  unbanUser,
  useBans,
  useJoinRequests,
  useMembers,
  type Member,
  type MyStatus,
} from '../members/api';
import type { JoinAnswer, StackSummary } from '../types';
import type { DraftClass } from './ClassesSettings';
import { Tooltip } from '@/components/ui/Tooltip';

// ── 멤버 변경 초안 (클래스 주기 · 운영진 지정) ──────────────────────────────────
type Edit = { classes?: string[]; admin?: boolean };

export function useMemberEditsDraft(stackId: string) {
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const dirty = Object.keys(edits).length > 0;
  return {
    label: '멤버',
    edits,
    dirty,
    problem: null as string | null,
    setClasses: (m: Member, classes: string[]) =>
      setEdits((cur) => {
        const next = { ...cur, [m.userId]: { ...cur[m.userId], classes } };
        if ([...classes].sort().join() === [...m.classes].sort().join()) delete next[m.userId]!.classes;
        if (!next[m.userId]!.classes && next[m.userId]!.admin === undefined) delete next[m.userId];
        return next;
      }),
    setAdmin: (m: Member, admin: boolean) =>
      setEdits((cur) => {
        const next = { ...cur, [m.userId]: { ...cur[m.userId], admin } };
        if (admin === (m.role === 'admin')) delete next[m.userId]!.admin;
        if (!next[m.userId]!.classes && next[m.userId]!.admin === undefined) delete next[m.userId];
        return next;
      }),
    reset: () => setEdits({}),
    save: async () => {
      for (const [userId, e] of Object.entries(edits)) {
        if (e.admin !== undefined) await setMemberAdmin(stackId, userId, e.admin);
        if (e.classes) await setMemberClasses(stackId, userId, e.classes);
      }
      setEdits({});
      refreshMembers(qc, stackId);
    },
  };
}
export type MemberEditsDraft = ReturnType<typeof useMemberEditsDraft>;

type Tab = 'members' | 'requests' | 'bans';

export function MembersSettings({
  stack,
  status,
  classes,
  draft,
  locked,
}: {
  stack: StackSummary;
  status: MyStatus;
  classes: DraftClass[];
  draft: MemberEditsDraft;
  locked: boolean;
}) {
  const can = (p: string) => status.permissions.includes(p as never);
  const requests = useJoinRequests(stack.id, can('manage_joins'));
  const bans = useBans(stack.id, can('manage_members'));
  const [tab, setTab] = useState<Tab>('members');
  const [total, setTotal] = useState(0);
  const tabs: { id: Tab; label: string; count: number; show: boolean }[] = [
    { id: 'members', label: '멤버', count: total, show: true },
    { id: 'requests', label: '가입 신청', count: requests.data?.length ?? 0, show: can('manage_joins') },
    { id: 'bans', label: '차단', count: bans.data?.length ?? 0, show: can('manage_members') },
  ];

  return (
    <div className="flex flex-col gap-3" inert={locked}>
      <LayoutGroup id="member-tabs">
        <div role="tablist" className="flex w-fit gap-1 rounded-xl border border-border bg-surface p-1">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'relative flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] transition-colors',
                  tab === t.id ? 'font-medium text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {tab === t.id && <motion.span layoutId="tab" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />}
                <span className="relative z-[1]">{t.label}</span>
                <span
                  className={cn(
                    'relative z-[1] rounded-full px-1.5 text-[11px] tabular-nums',
                    t.id === 'requests' && t.count > 0 ? 'bg-accent text-on-accent' : 'bg-bg text-text-subtle',
                  )}
                >
                  <AnimatedNumber value={t.count} />
                </span>
              </button>
            ))}
        </div>
      </LayoutGroup>

      <Swap id={tab}>
        {tab === 'members' ? (
          <MembersTab stack={stack} status={status} classes={classes} draft={draft} onTotal={setTotal} />
        ) : tab === 'requests' ? (
          <RequestsTab stack={stack} status={status} />
        ) : (
          <BansTab stack={stack} />
        )}
      </Swap>
    </div>
  );
}

// ── 멤버 ──────────────────────────────────────────────────────────────────
function MembersTab({
  stack,
  status,
  classes,
  draft,
  onTotal,
}: {
  stack: StackSummary;
  status: MyStatus;
  classes: DraftClass[];
  draft: MemberEditsDraft;
  onTotal: (n: number) => void;
}) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [classFilter, setClassFilter] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const members = useMembers(stack.id, debounced, classFilter);
  useEffect(() => {
    if (members.data && !debounced && !classFilter) onTotal(members.data.total);
  }, [members.data, debounced, classFilter, onTotal]);

  // 클래스 위치(위가 큼) · 색
  const pos = useMemo(() => new Map(classes.map((c, i) => [c.id, classes.length - i])), [classes]);
  const byId = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sortClasses = (ids: string[]) => ids.filter((id) => byId.has(id)).sort((a, b) => (pos.get(b) ?? 0) - (pos.get(a) ?? 0));

  // 편집 반영한 멤버
  const view = (members.data?.items ?? []).map((m) => {
    const e = draft.edits[m.userId];
    return {
      m,
      role: e?.admin === undefined ? m.role : e.admin ? ('admin' as const) : ('member' as const),
      classes: sortClasses(e?.classes ?? m.classes),
      changed: !!e,
    };
  });

  // 묶음: 소유자 · 운영진 → 따로 보이기 클래스(높은 순) → 멤버
  const groups: { key: string; label: ReactNode; items: typeof view }[] = [];
  const staff = view.filter((v) => v.role !== 'member');
  if (staff.length) groups.push({ key: 'staff', label: '소유자 · 운영진', items: staff });
  const rest = view.filter((v) => v.role === 'member');
  const taken = new Set<string>();
  for (const c of classes.filter((x) => x.hoist)) {
    const items = rest.filter((v) => !taken.has(v.m.userId) && v.classes.find((id) => byId.get(id)?.hoist) === c.id);
    items.forEach((v) => taken.add(v.m.userId));
    if (items.length)
      groups.push({
        key: c.id,
        label: (
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: c.color }} />
            {c.name}
          </span>
        ),
        items,
      });
  }
  const plain = rest.filter((v) => !taken.has(v.m.userId));
  if (plain.length) groups.push({ key: 'members', label: '멤버', items: plain });

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border-strong bg-bg px-3 focus-within:border-accent">
          <Search className="size-4 shrink-0 text-text-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름 · 아이디로 찾기"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-text-subtle"
          />
        </label>
        {/* 클래스로 거르기 (드롭다운) */}
        {classes.length > 0 && (
          <Select
            label="클래스로 거르기"
            menuLabel="클래스"
            size="md"
            placement="bottom-end"
            width={200}
            className="shrink-0"
            value={classFilter ?? ''}
            onChange={(v) => setClassFilter(v || null)}
            options={[
              { value: '', label: '전체 클래스' },
              ...classes.map((c, i) => ({
                value: c.id,
                label: c.name,
                separated: i === 0,
                icon: <span className="size-2.5 rounded-full" style={{ background: c.color }} />,
              })),
            ]}
          />
        )}
      </div>

      <div className="mt-4">
        <Swap id={members.isPending ? 'loading' : view.length ? 'list' : 'empty'}>
          {members.isPending ? (
            <div className="h-24" />
          ) : view.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-subtle">{debounced || classFilter ? '찾는 멤버가 없어요' : '아직 멤버가 없어요'}</p>
          ) : (
            <div className="flex flex-col gap-4">
              {groups.map((g) => (
                <div key={g.key}>
                  <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[12px] font-medium text-text-subtle">
                    {g.label}
                    <span className="tabular-nums">· {g.items.length}</span>
                  </p>
                  <ul className="flex flex-col">
                    <AnimatePresence initial={false}>
                      {g.items.map((v) => (
                        <MemberRow key={v.m.userId} stack={stack} status={status} v={v} classes={classes} byId={byId} pos={pos} draft={draft} />
                      ))}
                    </AnimatePresence>
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Swap>
      </div>
    </section>
  );
}

function MemberRow({
  stack,
  status,
  v,
  classes,
  byId,
  pos,
  draft,
}: {
  stack: StackSummary;
  status: MyStatus;
  v: { m: Member; role: Member['role']; classes: string[]; changed: boolean };
  classes: DraftClass[];
  byId: Map<string, DraftClass>;
  pos: Map<string, number>;
  draft: MemberEditsDraft;
}) {
  const uid = useUserId();
  const qc = useQueryClient();
  const ref = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState(false);
  const [confirm, setConfirm] = useState<null | 'kick' | 'ban'>(null);
  const { m } = v;
  const me = m.userId === uid;
  const admin = status.role === 'owner' || status.role === 'admin';
  const myRank = status.rank ?? 0;
  const theirRank = m.role === 'owner' ? 1000002 : m.role === 'admin' ? 1000001 : Math.max(0, ...m.classes.map((id) => pos.get(id) ?? 0));
  const canClasses = status.permissions.includes('manage_classes') && (admin || me || theirRank < myRank);
  const canKick = status.permissions.includes('manage_members') && !me && m.role !== 'owner' && myRank > theirRank;
  const canAdmin = status.role === 'owner' && m.role !== 'owner';
  const showClasses = canClasses && classes.length > 0;
  const top = v.classes.map((id) => byId.get(id)).find(Boolean);
  const assignable = (c: DraftClass) => admin || ((pos.get(c.id) ?? 0) < myRank && c.permissions.every((p) => status.permissions.includes(p)));

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={spring.smooth}
      className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2/50"
    >
      <Link to={profileHref(m.handle)} aria-label={`${m.displayName} 프로필`} className="shrink-0 rounded-full">
        <UserAvatar userId={m.userId} name={m.displayName} url={m.avatarUrl} className="size-9 text-sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Link to={profileHref(m.handle)} className="flex min-w-0 text-[14px] font-medium hover:underline" style={top ? { color: top.color } : undefined}>
            <NameTag userId={m.userId} name={m.displayName} />
          </Link>
          {v.role !== 'member' && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
              {v.role === 'owner' ? <Crown className="size-2.5" /> : <ShieldCheck className="size-2.5" />}
              {ROLE_NAME[v.role]}
            </span>
          )}
          <AnimatePresence>
            {v.changed && (
              <motion.span
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                className="inline-flex shrink-0"
              >
                <Tooltip label="저장하지 않은 변경" side="top">
                  <span aria-label="저장하지 않은 변경" className="size-1.5 rounded-full bg-accent" />
                </Tooltip>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-text-subtle">
          <span className="truncate">@{m.handle}</span>
          <span>{formatDay(m.joinedAt)} 가입</span>
        </div>
        {v.classes.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {v.classes.map((id) => {
              const c = byId.get(id)!;
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-0.5 text-[11px] text-text-muted">
                  <span className="size-1.5 rounded-full" style={{ background: c.color }} />
                  {c.name}
                </span>
              );
            })}
          </div>
        )}
      </div>
      {(showClasses || canKick || canAdmin) && (
        <>
          <button
            ref={ref}
            type="button"
            aria-label={`${m.displayName} 관리`}
            onClick={() => setMenu((x) => !x)}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <MoreHorizontal className="size-4" />
          </button>
          <Menu open={menu} onClose={() => setMenu(false)} anchor={ref} placement="bottom-end" width={220} label={`${m.displayName} 관리`}>
            {showClasses && (
              <MenuItem
                icon={<Tags className="size-4" />}
                onSelect={() => {
                  setMenu(false);
                  setPicker(true);
                }}
              >
                클래스 주기
              </MenuItem>
            )}
            {canAdmin && (
              <MenuItem
                icon={v.role === 'admin' ? <ShieldOff className="size-4" /> : <ShieldCheck className="size-4" />}
                onSelect={() => {
                  setMenu(false);
                  draft.setAdmin(m, v.role !== 'admin');
                }}
              >
                {v.role === 'admin' ? '운영진에서 내리기' : '운영진으로 지정'}
              </MenuItem>
            )}
            {canKick && (
              <>
                {(showClasses || canAdmin) && <MenuSeparator />}
                <MenuItem
                  icon={<UserMinus className="size-4" />}
                  danger
                  onSelect={() => {
                    setMenu(false);
                    setConfirm('kick');
                  }}
                >
                  내보내기
                </MenuItem>
                <MenuItem
                  icon={<BanIcon className="size-4" />}
                  danger
                  onSelect={() => {
                    setMenu(false);
                    setConfirm('ban');
                  }}
                >
                  내보내고 차단
                </MenuItem>
              </>
            )}
          </Menu>
          <ClassPicker
            open={picker}
            anchor={ref}
            onClose={() => setPicker(false)}
            classes={classes}
            selected={v.classes}
            assignable={assignable}
            onChange={(ids) => draft.setClasses(m, ids)}
          />
          <KickDialog
            mode={confirm}
            name={m.displayName}
            onClose={() => setConfirm(null)}
            onConfirm={async (reason) => {
              await kickMember(stack.id, m.userId, confirm === 'ban', reason);
              refreshMembers(qc, stack.id);
              toast(confirm === 'ban' ? `${m.displayName} 님을 내보내고 차단했어요` : `${m.displayName} 님을 내보냈어요`);
            }}
          />
        </>
      )}
    </motion.li>
  );
}

function ClassPicker({
  open,
  anchor,
  onClose,
  classes,
  selected,
  assignable,
  onChange,
}: {
  open: boolean;
  anchor: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  classes: DraftClass[];
  selected: string[];
  assignable: (c: DraftClass) => boolean;
  onChange: (ids: string[]) => void;
}) {
  return (
    <Menu open={open} onClose={onClose} anchor={anchor} placement="bottom-end" width={240} label="클래스 주기">
      <MenuLabel>클래스 (여러 개 가능 · 저장할 때 반영)</MenuLabel>
      {classes.map((c) => {
        const on = selected.includes(c.id);
        const ok = assignable(c);
        return (
          <MenuItem
            key={c.id}
            disabled={!ok}
            icon={
              <span
                className={cn(
                  'grid size-4 place-items-center rounded border transition-colors',
                  on ? 'border-accent bg-accent text-on-accent' : 'border-border-strong',
                )}
              >
                <AnimatePresence>
                  {on && (
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring.snappy}>
                      <Check className="size-3" strokeWidth={3} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
            }
            hint={!ok ? '내 위계 위' : undefined}
            onSelect={() => onChange(on ? selected.filter((x) => x !== c.id) : [...selected, c.id])}
          >
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: c.color }} />
              {c.name}
            </span>
          </MenuItem>
        );
      })}
    </Menu>
  );
}

function KickDialog({
  mode,
  name,
  onClose,
  onConfirm,
}: {
  mode: null | 'kick' | 'ban';
  name: string;
  onClose: () => void;
  onConfirm: (reason: string | null) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode) setReason('');
  }, [mode]);
  return (
    <Dialog
      open={!!mode}
      onClose={() => !busy && onClose()}
      dismissable={!busy}
      title={mode === 'ban' ? `${name} 님을 내보내고 차단할까요?` : `${name} 님을 내보낼까요?`}
      description={
        mode === 'ban' ? '차단하면 다시 가입하거나 신청할 수 없어요. 차단 탭에서 풀 수 있어요.' : '내보내도 다시 가입할 수 있어요. 받은 클래스는 사라져요.'
      }
    >
      {mode === 'ban' && (
        <input
          data-autofocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          placeholder="사유 (선택, 운영진만 봐요)"
          className="mb-4 h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[14px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
        />
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          취소
        </Button>
        <Button
          variant="danger"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm(reason.trim() || null);
              onClose();
            } catch (e) {
              toast((e as Error).message, 'danger');
            } finally {
              setBusy(false);
            }
          }}
        >
          {mode === 'ban' ? '내보내고 차단' : '내보내기'}
        </Button>
      </div>
    </Dialog>
  );
}

// ── 가입 신청 ─────────────────────────────────────────────────────────────
function RequestsTab({ stack, status }: { stack: StackSummary; status: MyStatus }) {
  const qc = useQueryClient();
  const requests = useJoinRequests(stack.id, true);
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (userId: string, kind: 'approve' | 'reject' | 'ban', name: string) => {
    setBusy(userId + kind);
    try {
      if (kind === 'ban') await banUser(stack.id, userId, '가입 신청 거절');
      else await reviewJoinRequest(stack.id, userId, kind === 'approve');
      refreshMembers(qc, stack.id);
      toast(kind === 'approve' ? `${name} 님이 멤버가 됐어요` : kind === 'ban' ? `${name} 님의 신청을 거절하고 차단했어요` : `${name} 님의 신청을 거절했어요`);
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(null);
    }
  };
  const list = requests.data ?? [];
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <Swap id={requests.isPending ? 'loading' : list.length ? 'list' : 'empty'}>
        {requests.isPending ? (
          <div className="h-24" />
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-sm text-text-subtle">
            기다리는 가입 신청이 없어요
            {stack.joinMode !== 'approval' && <span className="mt-1 block text-xs">가입 방식이 "승인 후 가입" 일 때 신청이 들어와요.</span>}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {list.map((r) => (
                <motion.li
                  key={r.userId}
                  layout="position"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="rounded-xl border border-border bg-bg p-3"
                >
                  <div className="flex items-center gap-3">
                    <Link to={profileHref(r.handle)} aria-label={`${r.displayName} 프로필`} className="shrink-0 rounded-full">
                      <UserAvatar name={r.displayName} url={r.avatarUrl} className="size-9 text-sm" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={profileHref(r.handle)} className="block truncate text-[14px] font-medium hover:underline">
                        {r.displayName}
                      </Link>
                      <p className="truncate text-[12px] text-text-subtle">
                        @{r.handle} · {formatDay(r.createdAt)} 신청
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {status.permissions.includes('manage_members') && (
                        <Button
                          variant="ghost"
                          className="h-8 px-2.5 text-[12px] text-danger"
                          icon={<UserX className="size-3.5" />}
                          loading={busy === r.userId + 'ban'}
                          onClick={() => void act(r.userId, 'ban', r.displayName)}
                        >
                          <span className="hidden sm:inline">거절 · 차단</span>
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        className="h-8 px-2.5 text-[12px]"
                        icon={<X className="size-3.5" />}
                        loading={busy === r.userId + 'reject'}
                        onClick={() => void act(r.userId, 'reject', r.displayName)}
                      >
                        거절
                      </Button>
                      <Button
                        variant="primary"
                        className="h-8 px-2.5 text-[12px]"
                        icon={<Check className="size-3.5" />}
                        loading={busy === r.userId + 'approve'}
                        onClick={() => void act(r.userId, 'approve', r.displayName)}
                      >
                        승인
                      </Button>
                    </div>
                  </div>
                  {r.answers.length > 0 && <Answers answers={r.answers} />}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Swap>
    </section>
  );
}

/** 가입 신청 답 (그때의 질문과 함께). 많으면 처음 3개만, 나머지는 펼쳐서 */
function Answers({ answers }: { answers: JoinAnswer[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? answers : answers.slice(0, 3);
  return (
    <div className="mt-2.5 rounded-lg bg-surface px-3 py-2.5 text-[13px]">
      <AutoHeight>
        <dl className="flex flex-col gap-2.5">
          {shown.map((a, i) => (
            <div key={a.id ?? i} className="min-w-0">
              <dt className="text-[11px] text-text-subtle">
                {i + 1}. {a.title}
              </dt>
              <dd className="mt-0.5 min-w-0">
                <AnswerValue a={a} />
              </dd>
            </div>
          ))}
        </dl>
      </AutoHeight>
      {answers.length > 3 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-2 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
        >
          <motion.span animate={{ rotate: all ? 180 : 0 }} transition={spring.snappy} className="grid">
            <ChevronDown className="size-3.5" />
          </motion.span>
          {all ? '접기' : `답 ${answers.length - 3}개 더 보기`}
        </button>
      )}
    </div>
  );
}

function AnswerValue({ a }: { a: JoinAnswer }) {
  const v = a.value;
  if (a.type === 'agree')
    return v === true ? (
      <span className="inline-flex items-center gap-1 text-success">
        <Check className="size-3.5" />
        동의함
      </span>
    ) : (
      <span className="text-text-subtle">동의하지 않음</span>
    );
  if (Array.isArray(v))
    return v.length ? (
      <span className="flex flex-wrap gap-1">
        {v.map((x) => (
          <span key={x} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[12px]">
            {x}
          </span>
        ))}
      </span>
    ) : (
      <span className="text-text-subtle">고르지 않음</span>
    );
  if (typeof v === 'string' && v)
    return a.type === 'single' ? (
      <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[12px]">{v}</span>
    ) : (
      <p className="break-words whitespace-pre-wrap">{v}</p>
    );
  return <span className="text-text-subtle">답 없음</span>;
}

// ── 차단 ──────────────────────────────────────────────────────────────────
function BansTab({ stack }: { stack: StackSummary }) {
  const qc = useQueryClient();
  const bans = useBans(stack.id, true);
  const [busy, setBusy] = useState<string | null>(null);
  const list = bans.data ?? [];
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <Swap id={bans.isPending ? 'loading' : list.length ? 'list' : 'empty'}>
        {bans.isPending ? (
          <div className="h-24" />
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-sm text-text-subtle">차단한 사람이 없어요</p>
        ) : (
          <ul className="flex flex-col">
            <AnimatePresence initial={false}>
              {list.map((b) => (
                <motion.li
                  key={b.userId}
                  layout="position"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="flex items-center gap-3 rounded-xl px-2 py-2.5"
                >
                  <Link to={profileHref(b.handle)} aria-label={`${b.displayName} 프로필`} className="shrink-0 rounded-full">
                    <UserAvatar name={b.displayName} url={b.avatarUrl} className="size-9 text-sm" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to={profileHref(b.handle)} className="block truncate text-[14px] font-medium hover:underline">
                      {b.displayName}
                    </Link>
                    <p className="truncate text-[12px] text-text-subtle">
                      @{b.handle} · {formatDay(b.createdAt)}
                      {b.bannedByName ? ` · ${b.bannedByName} 님이 차단` : ''}
                    </p>
                    {b.reason && <p className="mt-0.5 truncate text-[12px] text-text-muted">사유: {b.reason}</p>}
                  </div>
                  <Button
                    variant="secondary"
                    className="h-8 shrink-0 px-3 text-[12px]"
                    loading={busy === b.userId}
                    onClick={async () => {
                      setBusy(b.userId);
                      try {
                        await unbanUser(stack.id, b.userId);
                        refreshMembers(qc, stack.id);
                        toast(`${b.displayName} 님의 차단을 풀었어요`);
                      } catch (e) {
                        toast((e as Error).message, 'danger');
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    차단 해제
                  </Button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Swap>
    </section>
  );
}
