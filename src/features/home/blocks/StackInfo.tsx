import { mergeAttributes, Node } from '@tiptap/core';
import { profileHref } from '@/features/profile/publicProfile';
import { Link } from 'react-router';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Activity, CalendarDays, Crown, DoorOpen, FileText, SlidersHorizontal, Users } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { StackAvatar } from '@/components/StackAvatar';
import { UserAvatar } from '@/components/UserAvatar';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Popover } from '@/components/ui/Popover';
import { useBlockCtx } from '@/features/posts/editor/blocks/context';
import { avatarOf, useMyStatus } from '@/features/stacks/members/api';
import { JoinControls } from '@/features/stacks/members/JoinControls';
import { useStack, useStackCounts, useStackDetails } from '@/features/stacks/queries';
import type { StackSummary } from '@/features/stacks/types';
import { Switch } from '@/features/widgets/inspector/fields';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';

/** 보일 수 있는 항목 (순서대로) */
const ITEMS = [
  { key: 'desc', label: '소개' },
  { key: 'stats', label: '숫자 (멤버 · 글 · 개설일)' },
  { key: 'owner', label: '주인' },
  { key: 'join', label: '가입 방식' },
  { key: 'activity', label: '최근 활동' },
  { key: 'button', label: '가입 버튼 (멤버가 아닌 사람에게)' },
] as const;
type ItemKey = (typeof ITEMS)[number]['key'];
const ALL = ITEMS.map((i) => i.key).join(',');

const JOIN_LABEL: Record<StackSummary['joinMode'], string> = {
  open: '누구나 바로 가입',
  approval: '운영진 승인 후 가입',
  invite: '초대받은 사람만',
  closed: '지금은 가입을 받지 않아요',
};

/** Stack 정보: 로고 · 이름 · 소개 · 멤버 수 · 글 수 · 개설일 · 주인 · 가입 방식 · 최근 활동 · 가입 버튼 (항목마다 켜고 끔) */
export const StackInfo = Node.create({
  name: 'stackInfo',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      show: {
        default: ALL,
        parseHTML: (el) => el.getAttribute('data-show') ?? ALL,
        renderHTML: (a) => ({ 'data-show': a.show }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-stack-info]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-stack-info': '' })],
  addNodeView: () => ReactNodeViewRenderer(StackInfoView),
});

const two = (n: number) => String(n).padStart(2, '0');

function StackInfoView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const ctx = useBlockCtx();
  const editing = editor.isEditable;
  const show = new Set(String(node.attrs.show ?? ALL).split(',').filter(Boolean) as ItemKey[]);
  const stack = useStack(ctx?.slug).data;
  const counts = useStackCounts(ctx?.stackId).data;
  const details = useStackDetails(ctx?.stackId).data;
  const member = !!useMyStatus(ctx?.stackId).data?.role;
  const btn = useRef<HTMLButtonElement>(null);
  const [opts, setOpts] = useState(false);
  const toggle = (k: ItemKey, on: boolean) => {
    const next = ITEMS.map((i) => i.key).filter((x) => (x === k ? on : show.has(x)));
    updateAttributes({ show: next.join(',') });
  };

  const created = details ? new Date(details.created_at) : null;
  const days = created ? Math.max(1, Math.floor((Date.now() - created.getTime()) / 864e5) + 1) : 0;
  const owner = details?.owner;
  const rows: { key: ItemKey; icon: ReactNode; label: string; value: ReactNode }[] = [];
  if (show.has('owner') && owner)
    rows.push({
      key: 'owner',
      icon: <Crown className="size-4" />,
      label: '주인',
      value: (
        <Link to={profileHref(owner.handle)} className="inline-flex min-w-0 items-center gap-1.5 hover:underline">
          <UserAvatar name={owner.display_name} url={avatarOf(owner)} className="size-5 text-[10px]" />
          <span className="truncate">{owner.display_name}</span>
        </Link>
      ),
    });
  if (show.has('join') && stack) rows.push({ key: 'join', icon: <DoorOpen className="size-4" />, label: '가입 방식', value: JOIN_LABEL[stack.joinMode] });
  if (show.has('activity'))
    rows.push({
      key: 'activity',
      icon: <Activity className="size-4" />,
      label: '최근 활동',
      value: counts?.lastPostAt ? `새 글 ${formatPostDate(counts.lastPostAt, 'relative')}` : '아직 글이 없어요',
    });

  return (
    <NodeViewWrapper className="my-4" contentEditable={false}>
      <section
        className={cn(
          // 글 사진 · 문단 모양(.post-content img · p 의 위아래 여백 등)이 로고 · 이름 · 소개에 붙지 않게 (간격은 아래에서 gap 으로)
          'relative rounded-2xl border border-border bg-surface p-5 transition-shadow [&_img]:m-0 [&_img]:max-w-none [&_img]:rounded-none [&_p]:m-0',
          selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
        )}
      >
        {/* 머리: 로고 · 이름 · 소개 */}
        <div className="flex items-center gap-4">
          <span className="size-14 shrink-0 overflow-hidden rounded-2xl text-[22px]">
            {stack ? <StackAvatar name={stack.name} icon={stack.icon} /> : <span className="block size-full animate-pulse bg-surface-2" />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {/* 글의 제목 · 문단 스타일(.post-content h3 · p 의 크기 · 줄 간격)이 덮어쓰지 않게 div 로 */}
            <div role="heading" aria-level={3} className="truncate text-[18px] leading-tight font-bold tracking-tight">
              {stack?.name ?? ' '}
            </div>
            {show.has('desc') && (
              <div className={cn('text-[14px] leading-snug whitespace-pre-line', stack?.description ? 'text-text-muted' : 'text-text-subtle')}>
                {stack?.description || '아직 소개가 없어요.'}
              </div>
            )}
          </div>
        </div>

        {/* 숫자 */}
        {show.has('stats') && (
          // 한 상자를 셋으로: 위 이름표 · 아래 큰 숫자 + 작은 단위 (세 칸 모두 같은 크기)
          <div className="mt-4 grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-bg">
            <Stat icon={<Users className="size-3.5" />} label="멤버" unit="명">
              <AnimatedNumber value={counts?.members ?? 0} />
            </Stat>
            <Stat icon={<FileText className="size-3.5" />} label="글" unit="개">
              <AnimatedNumber value={counts?.posts ?? 0} />
            </Stat>
            <Stat
              icon={<CalendarDays className="size-3.5" />}
              label="운영"
              unit="일째"
              sub={created ? `${created.getFullYear()}.${two(created.getMonth() + 1)}.${two(created.getDate())}. 개설` : undefined}
            >
              <AnimatedNumber value={days} />
            </Stat>
          </div>
        )}

        {/* 주인 · 가입 방식 · 최근 활동 */}
        {rows.length > 0 && (
          <dl className="mt-4 flex flex-col divide-y divide-border rounded-xl border border-border">
            {rows.map((r) => (
              <div key={r.key} className="flex items-center gap-3 px-3.5 py-2.5 text-[13px]">
                <dt className="flex w-20 shrink-0 items-center gap-1.5 text-text-subtle">
                  {r.icon}
                  {r.label}
                </dt>
                {/* 가운데 맞춤: 사진이 있는 값(주인)도 왼쪽 이름표와 같은 높이에 */}
                <dd className="flex min-w-0 flex-1 items-center text-text">
                  {typeof r.value === 'string' ? <span className="truncate">{r.value}</span> : r.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* 가입 버튼: 멤버가 아닌 사람에게 (쓰는 중에는 자리만) */}
        {show.has('button') && !member && stack && (
          <div className={cn('mt-4', editing && 'pointer-events-none opacity-60')}>
            <JoinControls stack={stack} block />
          </div>
        )}

        {/* 쓰는 중: 표시할 항목 */}
        {editing && (
          <>
            <button
              ref={btn}
              type="button"
              onClick={() => setOpts((v) => !v)}
              aria-expanded={opts}
              className="absolute top-3 right-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-bg/85 px-2.5 text-[12px] font-medium text-text shadow-sm backdrop-blur-md transition-colors hover:bg-bg"
            >
              <SlidersHorizontal className="size-3.5" />
              표시할 항목
            </button>
            <Popover open={opts} anchor={btn} onClose={() => setOpts(false)} label="표시할 항목" width={260} placement="bottom-end" className="p-3">
              <div className="flex flex-col gap-3">
                {ITEMS.map((i) => (
                  <Switch key={i.key} checked={show.has(i.key)} onChange={(v) => toggle(i.key, v)} label={i.label} />
                ))}
              </div>
            </Popover>
          </>
        )}
      </section>
    </NodeViewWrapper>
  );
}

function Stat({ icon, label, unit, sub, children }: { icon: ReactNode; label: string; unit: string; sub?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      <div className="flex items-center gap-1.5 text-[12px] text-text-subtle">
        {icon}
        {label}
      </div>
      <div className="flex items-baseline gap-1 tabular-nums">
        <span className="text-[22px] leading-none font-bold tracking-tight">{children}</span>
        <span className="text-[13px] font-medium text-text-muted">{unit}</span>
      </div>
      {sub && <div className="truncate text-[11px] text-text-subtle tabular-nums">{sub}</div>}
    </div>
  );
}
