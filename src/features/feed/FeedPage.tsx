import { useQueryClient } from '@tanstack/react-query';
import { Clock, Compass, Eye, Flame, Heart, LayoutGrid, LogIn, MessageSquare, Newspaper, Plus, Sparkles, TrendingUp } from 'lucide-react';
import { motion } from 'motion/react';
import { useId, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { UserAvatar } from '@/components/UserAvatar';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { DashedBorder } from '@/components/ui/DashedBorder';
import { LoadMore } from '@/components/ui/LoadMore';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useAuth, useUserId } from '@/features/auth/session';
import { useExplore, usePopularPosts } from '@/features/explore/api';
import { PopularPost, StackCard, StackRow } from '@/features/explore/parts';
import { profileHref } from '@/features/profile/publicProfile';
import { PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { badgesKey, useMyStacks } from '@/features/stacks/queries';
import { supabase } from '@/lib/supabase';
import type { StackSummary } from '@/features/stacks/types';
import { compact, formatPostDate } from '@/features/widgets/posts/postsConfig';
import { NoticeBadge } from '@/features/widgets/posts/PostsWidget';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { toggleFeedLike, useFeed, useFeedRealtime, type FeedItem, type FeedSort } from './api';

/**
 * 피드 (/): 가입한 Stack 들의 글을 한곳에
 * - 위: 가입한 Stack 로고 줄(새 글이 있으면 점, 누르면 그 Stack 글만) · 최신 / 인기(이번 주) 탭
 * - 카드: 대표 사진 · 공지 · 그 자리에서 좋아요
 * - 넓은 화면 오른쪽: 추천 Stack · 이번 주 인기 글
 * - 로그인 전 · 가입한 Stack 이 없으면: 안내와 함께 인기 글 · 추천 Stack 을 바로
 */
export function FeedPage() {
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const mine = useMyStacks();
  // 삭제 예정인 Stack 은 빼고
  const stacks = (mine.data ?? []).filter((s) => !s.deletionScheduledFor);
  const ids = stacks.map((s) => s.id);
  const [only, setOnly] = useState<string | null>(null);
  const [sort, setSort] = useState<FeedSort>('new');
  const qc = useQueryClient();
  const pick = only && ids.includes(only) ? only : null;
  const feed = useFeed(ids, pick, sort);
  useFeedRealtime(ids);
  const items = feed.data?.pages.flat() ?? [];
  const byId = new Map(stacks.map((s) => [s.id, s]));

  const state =
    !ready || (uid && mine.isPending)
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
  const discover = state === 'guest' || state === 'none';
  // 오른쪽 칸: 가입한 Stack 이 있을 때 (불러오는 동안에도 자리를 미리 잡아 폭이 바뀌며 덜컹이지 않게)
  const side = !!uid && ids.length > 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      {/* 오른쪽 칸이 있을 때만 두 칸 (둘러보기 화면은 본문이 넓게) */}
      <div className={cn('grid gap-10', side && 'xl:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">피드</h1>
          <p className="mt-1.5 text-[15px] text-text-muted">가입한 Stack 의 새 글이 여기에 모여요.</p>

          {stacks.length > 0 && (
            <>
              <StackStrip
                stacks={stacks}
                value={pick}
                onChange={(id) => {
                  setOnly(id);
                  // 피드에서 그 Stack 글만 골라 보면 본 것으로 (새 글 점 · 사이드바 배지가 꺼짐)
                  if (id)
                    void supabase.rpc('mark_stack_read', { p_stack: id }).then(({ error }) => {
                      if (!error) void qc.invalidateQueries({ queryKey: badgesKey(uid) });
                    });
                }}
              />
              <SortTabs value={sort} onChange={setSort} />
            </>
          )}

          <div className={stacks.length > 0 ? 'mt-4' : 'mt-6'}>
            <Swap id={`${state}:${pick ?? ''}:${sort}`}>
              {state === 'loading' ? (
                <div className="flex flex-col gap-3" aria-busy>
                  {Array.from({ length: 4 }, (_, i) => (
                    <div key={i} className="h-[132px] animate-pulse rounded-2xl border border-border bg-surface" />
                  ))}
                </div>
              ) : discover ? (
                <Discover guest={state === 'guest'} />
              ) : state === 'error' ? (
                <Notice icon={<Newspaper className="size-4" />} title="피드를 불러오지 못했어요" desc="잠시 후 다시 시도해 주세요." />
              ) : state === 'empty' ? (
                sort === 'popular' ? (
                  <Notice icon={<Flame className="size-4" />} title="이번 주 인기 글이 아직 없어요" desc="좋아요 · 댓글을 받은 글이 여기에 모여요.">
                    <CtaButton onClick={() => setSort('new')}>최신 글 보기</CtaButton>
                  </Notice>
                ) : (
                  <Notice icon={<Newspaper className="size-4" />} title="아직 새 글이 없어요" desc="가입한 Stack 에 글이 올라오면 여기에 보여요.">
                    <CtaLink to="/explore">다른 Stack 둘러보기</CtaLink>
                  </Notice>
                )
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
                        <FeedCard p={p} stack={byId.get(p.stackId)} rank={sort === 'popular' ? i + 1 : null} />
                      </motion.li>
                    ))}
                  </ul>
                  {feed.hasNextPage && <LoadMore onReach={() => !feed.isFetchingNextPage && void feed.fetchNextPage()} />}
                </>
              )}
            </Swap>
          </div>
        </div>

        {/* 넓은 화면 오른쪽: 추천 Stack · 이번 주 인기 글 (둘러보기 화면에서는 본문에 이미 있어 숨김) */}
        {side && (
          <aside className="hidden xl:block">
            {/* 따라 내려올 때 붙는 위치 = 처음 위치(페이지 위 여백 lg:pt-8) → 스크롤해도 움직였다 멈추지 않고 그 자리에 고정 */}
            <div className="sticky top-8 flex flex-col gap-8">
              <Suggested joined={new Set(ids)} />
              <WeeklyPopular />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** 가입한 Stack 로고 줄: 전체 · Stack 들 · 찾아보기 (마지막으로 본 뒤 새 글이 있으면 점 — 사이드바 배지와 같은 값) */
function StackStrip({ stacks, value, onChange }: { stacks: StackSummary[]; value: string | null; onChange: (id: string | null) => void }) {
  const fresh = (s: StackSummary) => s.unread > 0 && value !== s.id;
  return (
    <div role="radiogroup" aria-label="Stack 으로 거르기" className="no-scrollbar -mx-5 mt-6 flex gap-1 overflow-x-auto px-5 pb-1 lg:-mx-1 lg:px-1">
      <StripItem on={value === null} onClick={() => onChange(null)} label="전체">
        <span className="grid size-full place-items-center bg-surface-2 text-text-muted">
          <LayoutGrid className="size-5" />
        </span>
      </StripItem>
      {stacks.map((s) => (
        <StripItem key={s.id} on={value === s.id} onClick={() => onChange(s.id)} label={s.name} dot={fresh(s)}>
          <span className="block size-full text-[20px]">
            <StackAvatar name={s.name} icon={s.icon} />
          </span>
        </StripItem>
      ))}
      <Link to="/explore" className="group flex w-[68px] shrink-0 flex-col items-center gap-1.5 rounded-xl py-1.5">
        {/* 점선 테두리: 기본 점선은 둥근 모서리에서 점이 끊겨 잘린 듯 보여서, 둘레를 같은 간격으로 나눠 그림 */}
        <span className="relative grid size-[52px] place-items-center text-text-subtle transition-colors group-hover:text-accent">
          <DashedBorder radius={16} width={1.5} className="text-border-strong transition-colors group-hover:text-accent" />
          <Plus className="relative size-5" />
        </span>
        <span className="w-full truncate text-center text-[11.5px] text-text-subtle">찾아보기</span>
      </Link>
    </div>
  );
}

function StripItem({ on, onClick, label, dot, children }: { on: boolean; onClick: () => void; label: string; dot?: boolean; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={label} onClick={onClick} className="group flex w-[68px] shrink-0 flex-col items-center gap-1.5 rounded-xl py-1.5">
      <span className="relative">
        <motion.span
          className={cn('block size-[52px] overflow-hidden rounded-2xl ring-2 ring-offset-2 ring-offset-bg transition-shadow', on ? 'ring-accent' : 'ring-transparent')}
          whileTap={{ scale: 0.94 }}
          transition={spring.snappy}
        >
          {children}
        </motion.span>
        {/* 새 글 점 */}
        <motion.span
          aria-hidden
          initial={false}
          animate={{ scale: dot ? 1 : 0, opacity: dot ? 1 : 0 }}
          transition={spring.snappy}
          className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-accent ring-2 ring-bg"
        />
      </span>
      <span className={cn('w-full truncate text-center text-[11.5px] transition-colors', on ? 'font-medium text-text' : 'text-text-muted group-hover:text-text')}>{label}</span>
    </button>
  );
}

/** 최신 · 인기 탭 */
function SortTabs({ value, onChange }: { value: FeedSort; onChange: (v: FeedSort) => void }) {
  const id = useId();
  const tabs: { v: FeedSort; label: string; icon: ReactNode }[] = [
    { v: 'new', label: '최신', icon: <Clock className="size-3.5" /> },
    { v: 'popular', label: '이번 주 인기', icon: <Flame className="size-3.5" /> },
  ];
  return (
    <div role="tablist" aria-label="피드 정렬" className="mt-4 inline-flex rounded-xl bg-surface p-1">
      {tabs.map((t) => (
        <button
          key={t.v}
          type="button"
          role="tab"
          aria-selected={value === t.v}
          onClick={() => onChange(t.v)}
          className={cn('relative inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors', value === t.v ? 'text-text' : 'text-text-muted hover:text-text')}
        >
          {value === t.v && <motion.span layoutId={`${id}-sort`} transition={spring.snappy} className="absolute inset-0 rounded-lg bg-surface-2" />}
          <span className="relative">{t.icon}</span>
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

function FeedCard({ p, stack, rank }: { p: FeedItem; stack: StackSummary | undefined; rank: number | null }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const url = stack ? `/s/${stack.slug}/p/${p.id}` : '#';
  const prefix = p.prefixId ? (p.board?.prefixes.find((x) => x.id === p.prefixId) ?? null) : null;
  return (
    <article
      role="link"
      tabIndex={0}
      aria-label={p.title}
      onClick={() => navigate(url)}
      onKeyDown={(e) => e.key === 'Enter' && navigate(url)}
      className="flex cursor-pointer gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-text-subtle">
          {rank !== null && <span className={cn('mr-0.5 shrink-0 text-[13px] font-bold tabular-nums', rank <= 3 ? 'text-accent' : 'text-text-subtle')}>{rank}</span>}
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
          {p.notice && <NoticeBadge />}
          <PrefixChip prefix={prefix} />
          <span className="min-w-0 truncate">{p.title}</span>
        </h2>
        {p.excerpt && <p className="line-clamp-2 text-[14px] leading-relaxed text-text-muted">{p.excerpt}</p>}

        <div className="mt-auto flex items-center gap-3 pt-0.5 text-[12px] text-text-subtle tabular-nums">
          {p.author.handle ? (
            <Link
              to={profileHref(p.author.handle)}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-md hover:text-text"
            >
              <UserAvatar name={p.author.displayName} url={p.author.avatarUrl} className="size-5 text-[10px]" />
              <span className="truncate text-text-muted hover:text-text">{p.author.displayName}</span>
            </Link>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <UserAvatar name={p.author.displayName} url={p.author.avatarUrl} className="size-5 text-[10px]" />
              <span className="truncate text-text-muted">{p.author.displayName}</span>
            </span>
          )}
          <span className="ml-auto inline-flex items-center gap-1">
            <MessageSquare className="size-3.5" />
            {compact(p.comments)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Eye className="size-3.5" />
            {compact(p.views)}
          </span>
          <LikeButton p={p} onToggle={() => toggleFeedLike(qc, p).catch((e: Error) => toast(e.message, 'danger'))} />
        </div>
      </div>
      {p.thumbUrl && (
        <img
          src={p.thumbUrl}
          alt=""
          loading="lazy"
          draggable={false}
          className="size-[92px] shrink-0 self-center rounded-xl border border-border object-cover sm:size-[108px]"
        />
      )}
    </article>
  );
}

/** 그 자리에서 좋아요 (누르면 하트가 톡) */
function LikeButton({ p, onToggle }: { p: FeedItem; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={p.liked ? '좋아요 취소' : '좋아요'}
      aria-pressed={p.liked}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className={cn(
        '-my-1 -mr-1.5 inline-flex h-7 items-center gap-1 rounded-full px-1.5 transition-colors',
        p.liked ? 'text-danger' : 'text-text-subtle hover:bg-surface-2 hover:text-text',
      )}
    >
      <motion.span key={String(p.liked)} initial={{ scale: p.liked ? 0.6 : 1 }} animate={{ scale: 1 }} transition={spring.snappy} className="grid">
        <Heart className={cn('size-3.5', p.liked && 'fill-current')} />
      </motion.span>
      <AnimatedNumber value={p.likes} />
    </button>
  );
}

/** 로그인 전 · 가입한 Stack 이 없을 때: 안내 + 지금 인기 글 + 추천 Stack */
function Discover({ guest }: { guest: boolean }) {
  const posts = usePopularPosts(6);
  const stacks = (useExplore('popular', '').data?.pages[0] ?? []).slice(0, 4);
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-surface p-5 sm:flex-row sm:items-center">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          {guest ? <LogIn className="size-5" /> : <Compass className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{guest ? '로그인하고 피드를 받아 보세요' : '마음에 드는 Stack 에 가입해 보세요'}</p>
          <p className="mt-0.5 text-[13px] text-text-muted">가입한 Stack 의 새 글이 여기에 모여요. 먼저 둘러볼 만한 글과 Stack 을 골라 봤어요.</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {guest && (
            <CtaLink to="/login" primary>
              로그인
            </CtaLink>
          )}
          <CtaLink to="/explore" primary={!guest}>
            Stack 탐색
          </CtaLink>
        </div>
      </div>

      {(posts.data?.length ?? 0) > 0 && (
        <Section icon={<TrendingUp className="size-4" />} title="지금 인기 글">
          <ol className="grid gap-x-6 rounded-2xl border border-border bg-surface px-4 py-2 sm:grid-cols-2 [&>li]:min-w-0">
            {posts.data!.map((p, i) => (
              <li key={p.id}>
                <PopularPost p={p} rank={i + 1} />
              </li>
            ))}
          </ol>
        </Section>
      )}

      {stacks.length > 0 && (
        <Section icon={<Sparkles className="size-4" />} title="추천 Stack">
          <ul className="grid gap-3 sm:grid-cols-2">
            {stacks.map((s) => (
              <li key={s.id}>
                <StackCard s={s} joined={false} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/** 오른쪽: 아직 가입하지 않은 인기 Stack */
function Suggested({ joined }: { joined: Set<string> }) {
  const stacks = (useExplore('popular', '').data?.pages[0] ?? []).filter((s) => !joined.has(s.id)).slice(0, 4);
  if (!stacks.length) return null;
  return (
    <Section icon={<Sparkles className="size-4" />} title="추천 Stack" more="/explore">
      <ul className="flex flex-col gap-2">
        {stacks.map((s) => (
          <li key={s.id}>
            <StackRow s={s} joined={false} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** 오른쪽: 이번 주 인기 글 (모든 공개 Stack) */
function WeeklyPopular() {
  const posts = usePopularPosts(5).data ?? [];
  if (!posts.length) return null;
  return (
    <Section icon={<TrendingUp className="size-4" />} title="지금 인기 글" more="/explore">
      <ol className="flex flex-col">
        {posts.map((p, i) => (
          <li key={p.id}>
            <PopularPost p={p} rank={i + 1} />
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Section({ icon, title, more, children }: { icon: ReactNode; title: string; more?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <span className="text-text-muted">{icon}</span>
        <h2 className="flex-1 text-[15px] font-semibold tracking-tight">{title}</h2>
        {more && (
          <Link to={more} className="text-[12.5px] text-text-subtle transition-colors hover:text-text">
            더 보기
          </Link>
        )}
      </div>
      {children}
    </section>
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

const ctaClass = (primary?: boolean) =>
  cn(
    'inline-flex h-9 items-center rounded-lg px-3.5 text-[13px] font-medium transition-colors',
    primary ? 'bg-accent text-on-accent hover:bg-accent-hover' : 'border border-border-strong text-text hover:bg-surface-2',
  );

function CtaLink({ to, primary, children }: { to: string; primary?: boolean; children: ReactNode }) {
  return (
    <Link to={to} className={ctaClass(primary)}>
      {children}
    </Link>
  );
}

function CtaButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={ctaClass()}>
      {children}
    </button>
  );
}
