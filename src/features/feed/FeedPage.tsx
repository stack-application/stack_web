import { Compass, Eye, Heart, ImageIcon, LogIn, MessageSquare, Newspaper } from 'lucide-react';
import { motion } from 'motion/react';
import { useId, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { UserAvatar } from '@/components/UserAvatar';
import { LoadMore } from '@/components/ui/LoadMore';
import { Swap } from '@/components/ui/Swap';
import { useAuth, useUserId } from '@/features/auth/session';
import { PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { useMyStacks } from '@/features/stacks/queries';
import type { StackSummary } from '@/features/stacks/types';
import { compact, formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { useFeed, useFeedRealtime, type FeedItem } from './api';

/** 피드 (/): 가입한 Stack 들의 새 글을 한곳에 */
export function FeedPage() {
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const mine = useMyStacks();
  // 삭제 예정인 Stack 은 빼고
  const stacks = (mine.data ?? []).filter((s) => !s.deletionScheduledFor);
  const ids = stacks.map((s) => s.id);
  const [only, setOnly] = useState<string | null>(null);
  const pick = only && ids.includes(only) ? only : null;
  const feed = useFeed(ids, pick);
  useFeedRealtime(ids);
  const items = feed.data?.pages.flat() ?? [];
  const byId = new Map(stacks.map((s) => [s.id, s]));

  const state = !ready || (uid && mine.isPending)
    ? 'loading'
    : !uid
      ? 'guest'
      : ids.length === 0
        ? 'none'
        : feed.isPending
          ? 'loading'
          : feed.isError
            ? 'error'
            : items.length
              ? 'list'
              : 'empty';

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="text-2xl font-semibold tracking-tight">피드</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">가입한 Stack 의 새 글이 여기에 모여요.</p>

      {stacks.length > 1 && <StackFilter stacks={stacks} value={pick} onChange={setOnly} />}

      <div className="mt-5">
        <Swap id={`${state}:${pick ?? ''}`}>
          {state === 'loading' ? (
            <div className="flex flex-col gap-3" aria-busy>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-[118px] animate-pulse rounded-2xl border border-border bg-surface" />
              ))}
            </div>
          ) : state === 'guest' ? (
            <Notice icon={<LogIn className="size-4" />} title="로그인하고 피드를 받아 보세요" desc="가입한 Stack 의 새 글이 여기에 모여요.">
              <CtaLink to="/login" primary>
                로그인
              </CtaLink>
              <CtaLink to="/explore">Stack 둘러보기</CtaLink>
            </Notice>
          ) : state === 'none' ? (
            <Notice icon={<Compass className="size-4" />} title="아직 가입한 Stack 이 없어요" desc="마음에 드는 Stack 에 가입하면 새 글이 여기에 모여요.">
              <CtaLink to="/explore" primary>
                Stack 둘러보기
              </CtaLink>
            </Notice>
          ) : state === 'error' ? (
            <Notice icon={<Newspaper className="size-4" />} title="피드를 불러오지 못했어요" desc="잠시 후 다시 시도해 주세요." />
          ) : state === 'empty' ? (
            <Notice icon={<Newspaper className="size-4" />} title="아직 새 글이 없어요" desc="가입한 Stack 에 글이 올라오면 여기에 보여요." />
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {items.map((p, i) => (
                  <motion.li
                    key={p.id}
                    layout="position"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...spring.smooth, delay: Math.min(i % 20, 6) * 0.03 }}
                  >
                    <FeedCard p={p} stack={byId.get(p.stackId)} />
                  </motion.li>
                ))}
              </ul>
              {feed.hasNextPage && <LoadMore onReach={() => !feed.isFetchingNextPage && void feed.fetchNextPage()} />}
            </>
          )}
        </Swap>
      </div>
    </div>
  );
}

function FeedCard({ p, stack }: { p: FeedItem; stack: StackSummary | undefined }) {
  const navigate = useNavigate();
  const url = stack ? `/s/${stack.slug}/p/${p.id}` : '#';
  const prefix = p.prefixId ? (p.board?.prefixes.find((x) => x.id === p.prefixId) ?? null) : null;
  return (
    <article
      role="link"
      tabIndex={0}
      aria-label={p.title}
      onClick={() => navigate(url)}
      onKeyDown={(e) => e.key === 'Enter' && navigate(url)}
      className="flex cursor-pointer flex-col gap-2 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-2/40"
    >
      <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-text-subtle">
        {stack && (
          <Link
            to={`/s/${stack.slug}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-md font-medium text-text-muted hover:text-text"
          >
            <span className="size-5 shrink-0 overflow-hidden rounded-md text-[10px]">
              <StackAvatar name={stack.name} icon={stack.icon} />
            </span>
            <span className="truncate">{stack.name}</span>
          </Link>
        )}
        {p.board && (
          <>
            <span aria-hidden>·</span>
            <span className="truncate">{p.board.name}</span>
          </>
        )}
        <span aria-hidden>·</span>
        <span className="shrink-0 tabular-nums">{formatPostDate(p.createdAt, 'relative')}</span>
      </div>

      <h2 className="flex min-w-0 items-center gap-2 text-[16px] leading-snug font-semibold tracking-tight">
        <PrefixChip prefix={prefix} />
        <span className="min-w-0 truncate">{p.title}</span>
        {p.hasImage && <ImageIcon className="size-4 shrink-0 text-text-subtle" aria-label="사진 있음" />}
      </h2>
      {p.excerpt && <p className="line-clamp-2 text-[14px] leading-relaxed text-text-muted">{p.excerpt}</p>}

      <div className="mt-0.5 flex items-center gap-3 text-[12px] text-text-subtle tabular-nums">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <UserAvatar name={p.author.displayName} url={p.author.avatarUrl} className="size-5 text-[10px]" />
          <span className="truncate text-text-muted">{p.author.displayName}</span>
        </span>
        <span className="ml-auto inline-flex items-center gap-1">
          <MessageSquare className="size-3.5" />
          {compact(p.comments)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Heart className="size-3.5" />
          {compact(p.likes)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Eye className="size-3.5" />
          {compact(p.views)}
        </span>
      </div>
    </article>
  );
}

/** 위쪽 Stack 거르기 줄: 전체 · Stack 들 (한 줄, 넘치면 옆으로) */
function StackFilter({ stacks, value, onChange }: { stacks: StackSummary[]; value: string | null; onChange: (id: string | null) => void }) {
  const id = useId();
  const items: { id: string | null; stack?: StackSummary }[] = [{ id: null }, ...stacks.map((s) => ({ id: s.id, stack: s }))];
  return (
    <div role="radiogroup" aria-label="Stack 으로 거르기" className="no-scrollbar -mx-1 mt-5 flex gap-1.5 overflow-x-auto px-1 py-0.5">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button
            key={it.id ?? 'all'}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(it.id)}
            className={cn(
              'relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
              on ? 'border-transparent text-text' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              it.stack && 'pl-1.5',
            )}
          >
            {on && <motion.span layoutId={`${id}-feed`} transition={spring.snappy} className="absolute inset-0 rounded-full border border-border-strong bg-surface-2" />}
            {it.stack && (
              <span className="relative size-5 overflow-hidden rounded-full text-[10px]">
                <StackAvatar name={it.stack.name} icon={it.stack.icon} />
              </span>
            )}
            <span className="relative">{it.stack?.name ?? '전체'}</span>
          </button>
        );
      })}
    </div>
  );
}

function Notice({ icon, title, desc, children }: { icon: ReactNode; title: string; desc: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">{icon}</span>
      <p className="mt-3 text-[14px] font-medium">{title}</p>
      <p className="mt-1 text-[13px] text-text-subtle">{desc}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

function CtaLink({ to, primary, children }: { to: string; primary?: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex h-9 items-center rounded-lg px-3.5 text-[13px] font-medium transition-colors',
        primary ? 'bg-accent text-on-accent hover:bg-accent-hover' : 'border border-border-strong text-text hover:bg-surface-2',
      )}
    >
      {children}
    </Link>
  );
}
