import { useInfiniteQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { FileText, History, MessageSquare, Settings2, Users, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { LoadMore } from '@/components/ui/LoadMore';
import { Swap } from '@/components/ui/Swap';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { profileHref } from '@/features/profile/publicProfile';
import { avatarOf } from '@/features/stacks/members/api';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { supabase } from '@/lib/supabase';

/**
 * 운영 기록 (Stack 설정 > 운영 기록): 운영진이 한 일 — 누가 · 언제 · 무엇을.
 * 기록은 서버 트리거가 남김 (stack_audit_log). 1년 지나면 지워짐
 */
type Person = { id: string; name: string; handle: string; avatarUrl: string | null } | null;
interface Entry {
  id: number;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
  actor: Person;
  target: Person;
}
type PRow = { id: string; display_name: string; handle: string; avatar_url: string | null; avatar_path: string | null } | null;
const person = (p: PRow): Person => (p ? { id: p.id, name: p.display_name, handle: p.handle, avatarUrl: avatarOf(p) } : null);

type Filter = 'all' | 'member' | 'post' | 'comment' | 'stack';
const FILTERS: { id: Filter; label: string; icon: LucideIcon; prefix: string[] }[] = [
  { id: 'all', label: '전체', icon: History, prefix: [] },
  { id: 'member', label: '멤버', icon: Users, prefix: ['member.', 'join.'] },
  { id: 'post', label: '글', icon: FileText, prefix: ['post.'] },
  { id: 'comment', label: '댓글 · 채팅', icon: MessageSquare, prefix: ['comment.', 'chat.'] },
  { id: 'stack', label: '설정', icon: Settings2, prefix: ['stack.', 'class.', 'promotion.', 'board.', 'home.', 'invite.', 'welcome.'] },
];
const PAGE = 40;

function useAuditLog(stackId: string, filter: Filter) {
  return useInfiniteQuery({
    queryKey: ['audit', stackId, filter],
    staleTime: 15_000,
    initialPageParam: 0,
    getNextPageParam: (last: Entry[], pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      let q = supabase
        .from('stack_audit_log')
        .select('id, action, detail, created_at, actor:profiles!actor_id(id, display_name, handle, avatar_url, avatar_path), target:profiles!target_user(id, display_name, handle, avatar_url, avatar_path)')
        .eq('stack_id', stackId);
      const prefixes = FILTERS.find((f) => f.id === filter)!.prefix;
      if (prefixes.length) q = q.or(prefixes.map((p) => `action.like.${p}*`).join(','));
      const { data, error } = await q
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<{ id: number; action: string; detail: Record<string, unknown> | null; created_at: string; actor: PRow; target: PRow }[]>();
      if (error) throw new Error('운영 기록을 불러오지 못했어요.');
      return data.map((r): Entry => ({ id: r.id, action: r.action, detail: r.detail ?? {}, createdAt: r.created_at, actor: person(r.actor), target: person(r.target) }));
    },
  });
}

const FIELD_LABEL: Record<string, string> = {
  name: '이름',
  slug: '주소',
  description: '소개',
  logo: '로고',
  banner: '배너',
  join: '참여 방식',
  owner: '주인',
};
const ROLE_LABEL: Record<string, string> = { owner: '주인', admin: '운영진', member: '멤버' };

/** 기록 한 줄의 문장 (사람 이름은 굵게 · 누르면 프로필) */
function sentence(e: Entry, slug: string): ReactNode {
  const d = e.detail as Record<string, string | string[] | null | undefined>;
  const who = <Name p={e.target} fallback="(탈퇴한 사용자)" />;
  const q = (v: unknown) => <span className="font-medium text-text">‘{String(v ?? '')}’</span>;
  const post = (v: unknown) =>
    typeof d.post_id === 'string' ? (
      <Link to={`/s/${slug}/p/${d.post_id}`} className="font-medium text-text underline decoration-border-strong underline-offset-2 hover:decoration-text">
        ‘{String(v ?? '')}’
      </Link>
    ) : (
      q(v)
    );
  switch (e.action) {
    case 'stack.update':
      return <>Stack {(Array.isArray(d.fields) ? d.fields : []).map((f) => FIELD_LABEL[f] ?? f).join(' · ')}을(를) 바꿨어요</>;
    case 'stack.delete_requested':
      return <>Stack 삭제를 요청했어요</>;
    case 'stack.delete_canceled':
      return <>Stack 삭제를 취소했어요</>;
    case 'join.approve':
      return <>{who}님의 가입을 받았어요</>;
    case 'join.reject':
      return <>{who}님의 가입 신청을 거절했어요</>;
    case 'member.kick':
      return <>{who}님을 내보냈어요</>;
    case 'member.ban':
      return (
        <>
          {who}님을 차단했어요{d.reason ? <span className="text-text-subtle"> · 이유: {String(d.reason)}</span> : null}
        </>
      );
    case 'member.unban':
      return <>{who}님의 차단을 풀었어요</>;
    case 'member.role':
      return (
        <>
          {who}님을 {ROLE_LABEL[String(d.to)] ?? String(d.to)}(으)로 바꿨어요
        </>
      );
    case 'member.class_add':
      return (
        <>
          {who}님에게 {q(d.class)} 클래스를 줬어요
        </>
      );
    case 'member.class_remove':
      return (
        <>
          {who}님의 {q(d.class)} 클래스를 뺐어요
        </>
      );
    case 'class.create':
      return <>{q(d.name)} 클래스를 만들었어요</>;
    case 'class.update':
      return <>{q(d.name)} 클래스를 고쳤어요</>;
    case 'class.delete':
      return <>{q(d.name)} 클래스를 지웠어요</>;
    case 'promotion.add':
      return <>{q(d.class)} 클래스로 자동 등업하는 규칙을 만들었어요</>;
    case 'promotion.update':
      return <>{q(d.class)} 클래스의 자동 등업 조건을 바꿨어요</>;
    case 'promotion.remove':
      return <>{q(d.class)} 클래스의 자동 등업 규칙을 지웠어요</>;
    case 'board.create':
      return <>{q(d.name)} 게시판을 만들었어요</>;
    case 'board.update':
      return <>{q(d.name)} 게시판 설정을 바꿨어요</>;
    case 'board.delete':
      return <>{q(d.name)} 게시판을 지웠어요</>;
    case 'post.hide':
      return (
        <>
          {who}님의 글 {post(d.title)}을(를) 가렸어요
        </>
      );
    case 'post.unhide':
      return (
        <>
          {who}님의 글 {post(d.title)}을(를) 다시 보이게 했어요
        </>
      );
    case 'post.pin':
      return <>글 {post(d.title)}을(를) 공지로 올렸어요</>;
    case 'post.unpin':
      return <>글 {post(d.title)}을(를) 공지에서 내렸어요</>;
    case 'post.delete':
      return (
        <>
          {who}님의 글 {q(d.title)}을(를) 지웠어요
        </>
      );
    case 'comment.hide':
      return (
        <>
          {who}님의 댓글 {post(d.excerpt)}을(를) 가렸어요
        </>
      );
    case 'comment.unhide':
      return (
        <>
          {who}님의 댓글 {post(d.excerpt)}을(를) 다시 보이게 했어요
        </>
      );
    case 'comment.delete':
      return (
        <>
          {who}님의 댓글 {post(d.excerpt)}을(를) 지웠어요
        </>
      );
    case 'chat.delete':
      return (
        <>
          {who}님의 채팅 메시지 {q(d.excerpt || '사진')}을(를) {q(d.board)} 에서 지웠어요
        </>
      );
    case 'home.update':
      return <>Stack 홈을 고쳤어요</>;
    case 'invite.create':
      return <>초대 링크를 만들었어요</>;
    case 'invite.revoke':
      return <>초대 링크를 없앴어요</>;
    case 'welcome.update':
      return <>환영 메시지를 바꿨어요</>;
    default:
      return <>{e.action}</>;
  }
}

function Name({ p, fallback }: { p: Person; fallback: string }) {
  if (!p) return <span className="font-medium text-text-muted">{fallback}</span>;
  return (
    <Link to={profileHref(p.handle)} className="inline-flex max-w-full font-medium text-text hover:underline">
      <NameTag userId={p.id} name={p.name} />
    </Link>
  );
}

const dayOf = (iso: string) => {
  const d = new Date(iso);
  const t = new Date();
  const y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return '오늘';
  if (d.toDateString() === y.toDateString()) return '어제';
  return `${d.getFullYear() !== t.getFullYear() ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일`;
};

export function AuditLogPanel({ stackId, slug }: { stackId: string; slug: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const log = useAuditLog(stackId, filter);
  const items = log.data?.pages.flat() ?? [];
  const state = log.isPending ? 'loading' : log.isError ? 'error' : items.length ? 'list' : 'empty';

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="운영 기록 거르기" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {FILTERS.map((f) => {
          const on = f.id === filter;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f.id)}
              className={cn(
                'relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors',
                on ? 'text-on-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text',
              )}
            >
              {on && <motion.span layoutId="audit-filter" className="absolute inset-0 z-0 rounded-full bg-accent" transition={spring.snappy} />}
              <f.icon className="relative z-[1] size-3.5" />
              <span className="relative z-[1]">{f.label}</span>
            </button>
          );
        })}
      </div>

      <Swap id={`${state}:${filter}`}>
        {state === 'loading' ? (
          <div className="flex flex-col gap-2" aria-busy>
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-surface" />
            ))}
          </div>
        ) : state !== 'list' ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-14 text-center">
            <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
              <History className="size-4" />
            </span>
            <p className="mt-3 text-[14px] font-medium">{state === 'error' ? '운영 기록을 불러오지 못했어요' : '아직 기록이 없어요'}</p>
            <p className="mt-1 text-[13px] text-text-subtle">
              {state === 'error' ? '잠시 후 다시 시도해 주세요.' : '멤버 관리 · 글 가리기 · 설정 바꾸기 같은 운영진의 일이 여기에 남아요.'}
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-surface">
            <ol className="flex flex-col">
              <AnimatePresence initial={false}>
                {items.map((e, i) => {
                  const day = dayOf(e.createdAt);
                  const newDay = i === 0 || dayOf(items[i - 1]!.createdAt) !== day;
                  return (
                    <motion.li key={e.id} layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={spring.smooth}>
                      {newDay && (
                        <p className={cn('px-4 pt-3 pb-1 text-[11.5px] font-medium text-text-subtle', i > 0 && 'mt-1 border-t border-border')}>{day}</p>
                      )}
                      <div className="flex items-start gap-3 px-4 py-2.5">
                        <UserAvatar userId={e.actor?.id} name={e.actor?.name ?? '?'} url={e.actor?.avatarUrl ?? null} className="mt-0.5 size-7 text-[11px]" />
                        <p className="min-w-0 flex-1 text-[13.5px] leading-relaxed break-words text-text-muted">
                          <Name p={e.actor} fallback="(탈퇴한 사용자)" />
                          님이 {sentence(e, slug)}
                        </p>
                        <span className="shrink-0 pt-0.5 text-[11.5px] text-text-subtle tabular-nums">{formatPostDate(e.createdAt, 'relative')}</span>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ol>
            {log.hasNextPage && <LoadMore onReach={() => !log.isFetchingNextPage && void log.fetchNextPage()} />}
          </div>
        )}
      </Swap>
    </div>
  );
}
