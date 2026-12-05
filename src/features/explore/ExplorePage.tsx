import { Activity, Compass, Flame, LayoutGrid, Search, Sparkles, TrendingUp, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { LoadMore, useDebounced } from '@/components/ui/LoadMore';
import { Select } from '@/components/ui/Select';
import { Swap } from '@/components/ui/Swap';
import { useMyStacks } from '@/features/stacks/queries';
import { spring } from '@/lib/motion';
import { useExplore, usePopularPosts, useRecentTitles, type ExploreSort } from './api';
import { PopularPost, StackCard, StackRow } from './parts';

const SORTS = [
  { value: 'popular' as ExploreSort, label: '인기순', icon: <Flame className="size-4" /> },
  { value: 'active' as ExploreSort, label: '활발한 순', icon: <Activity className="size-4" /> },
  { value: 'new' as ExploreSort, label: '새로운 순', icon: <Sparkles className="size-4" /> },
];


/**
 * Stack 탐색 (/explore)
 * - 검색어가 있으면 결과만
 * - 없으면: 인기 Stack(옆으로 넘기는 큰 카드) · 지금 인기 글 · 새로 생긴 Stack · 모든 Stack(정렬 · 이어서)
 *   Stack 이 적을 때는 같은 Stack 이 여러 번 나오지 않게 위 섹션을 숨김
 */
export function ExplorePage() {
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 250);
  const mine = new Set((useMyStacks().data ?? []).map((s) => s.id));

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <h1 className="text-2xl font-semibold tracking-tight">Stack 탐색</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">관심 있는 이야기가 모인 곳을 찾아 가입해 보세요.</p>

      <label className="relative mt-6 flex items-center">
        <Search className="pointer-events-none absolute left-3.5 size-4 text-text-subtle" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={40}
          placeholder="이름 · 주소 · 소개로 찾기"
          aria-label="Stack 찾기"
          className="h-11 w-full rounded-xl border border-border bg-surface pr-10 pl-10 text-[15px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
        />
        <AnimatePresence>
          {text && (
            <motion.button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => setText('')}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={spring.snappy}
              className="absolute right-2.5 grid size-6 place-items-center rounded-md text-text-subtle hover:bg-surface-2 hover:text-text"
            >
              <X className="size-3.5" />
            </motion.button>
          )}
        </AnimatePresence>
      </label>

      <Swap id={query ? 'search' : 'browse'} className="mt-8">
        {query ? <SearchResults query={query} mine={mine} /> : <Browse mine={mine} />}
      </Swap>
    </div>
  );
}

/** 검색하지 않을 때: 섹션들 */
function Browse({ mine }: { mine: Set<string> }) {
  const popular = useExplore('popular', '');
  const fresh = useExplore('new', '');
  const posts = usePopularPosts(6);
  const featured = (popular.data?.pages[0] ?? []).slice(0, 8);
  const newest = (fresh.data?.pages[0] ?? []).slice(0, 4);
  // Stack 이 적으면 위 섹션은 숨김 (모든 Stack 에 다 보이므로)
  const showFeatured = featured.length >= 3;
  const showNew = featured.length >= 5 && newest.length > 0;

  return (
    <div className="flex flex-col gap-10">
      {showFeatured && (
        <Section icon={<Flame className="size-4" />} title="인기 Stack" desc="멤버가 많은 곳">
          <ul className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 lg:-mx-10 lg:px-10">
            {featured.map((s, i) => (
              <Appear key={s.id} i={i} className="w-[272px] shrink-0 snap-start">
                <StackCard s={s} joined={mine.has(s.id)} />
              </Appear>
            ))}
          </ul>
        </Section>
      )}

      {(posts.data?.length ?? 0) > 0 && (
        <Section icon={<TrendingUp className="size-4" />} title="지금 인기 글" desc="좋아요 · 댓글이 많은 글">
          <ol className="grid gap-x-6 sm:grid-cols-2 [&>li]:min-w-0">
            {posts.data!.map((p, i) => (
              <Appear key={p.id} i={i}>
                <PopularPost p={p} rank={i + 1} />
              </Appear>
            ))}
          </ol>
        </Section>
      )}

      {showNew && (
        <Section icon={<Sparkles className="size-4" />} title="새로 생긴 Stack" desc="막 시작한 곳">
          <ul className="grid gap-2 sm:grid-cols-2">
            {newest.map((s, i) => (
              <Appear key={s.id} i={i}>
                <StackRow s={s} joined={mine.has(s.id)} />
              </Appear>
            ))}
          </ul>
        </Section>
      )}

      <AllStacks mine={mine} />
    </div>
  );
}

/** 모든 Stack: 정렬 · 내려가면 이어서 */
function AllStacks({ mine }: { mine: Set<string> }) {
  const [sort, setSort] = useState<ExploreSort>('popular');
  const list = useExplore(sort, '');
  const stacks = list.data?.pages.flat() ?? [];
  const recent = useRecentTitles(stacks.map((s) => s.id)).data;
  const state = list.isPending ? 'loading' : list.isError ? 'error' : stacks.length ? 'list' : 'empty';

  return (
    <Section
      icon={<LayoutGrid className="size-4" />}
      title="모든 Stack"
      action={<Select label="정렬" menuLabel="정렬" value={sort} onChange={setSort} options={SORTS} size="sm" width={168} placement="bottom-end" />}
    >
      <Swap id={`${sort}:${state}`}>
        {state === 'loading' ? (
          <CardSkeletons />
        ) : state === 'error' ? (
          <Empty title="Stack 목록을 불러오지 못했어요" desc="잠시 후 다시 시도해 주세요." />
        ) : state === 'empty' ? (
          <Empty title="아직 Stack 이 없어요" desc="첫 Stack 을 만들어 보세요." />
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stacks.map((s, i) => (
                <Appear key={s.id} i={i % 24}>
                  <StackCard s={s} joined={mine.has(s.id)} recent={recent?.get(s.id)} />
                </Appear>
              ))}
            </ul>
            {list.hasNextPage && <LoadMore onReach={() => !list.isFetchingNextPage && void list.fetchNextPage()} />}
          </>
        )}
      </Swap>
    </Section>
  );
}

/** 검색 결과 */
function SearchResults({ query, mine }: { query: string; mine: Set<string> }) {
  const list = useExplore('popular', query);
  const stacks = list.data?.pages.flat() ?? [];
  const recent = useRecentTitles(stacks.map((s) => s.id)).data;
  const state = list.isPending ? 'loading' : list.isError ? 'error' : stacks.length ? 'list' : 'empty';
  return (
    <Swap id={`${query}:${state}`}>
      {state === 'loading' ? (
        <CardSkeletons />
      ) : state === 'error' ? (
        <Empty title="Stack 목록을 불러오지 못했어요" desc="잠시 후 다시 시도해 주세요." />
      ) : state === 'empty' ? (
        <Empty title={`‘${query}’ 에 맞는 Stack 이 없어요`} desc="다른 검색어로 찾아 보세요." />
      ) : (
        <>
          <p className="mb-3 text-[13px] text-text-subtle">
            ‘{query}’ 검색 결과 {stacks.length}
            {list.hasNextPage ? '+' : ''}개
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stacks.map((s, i) => (
              <Appear key={s.id} i={i % 24}>
                <StackCard s={s} joined={mine.has(s.id)} recent={recent?.get(s.id)} />
              </Appear>
            ))}
          </ul>
          {list.hasNextPage && <LoadMore onReach={() => !list.isFetchingNextPage && void list.fetchNextPage()} />}
        </>
      )}
    </Swap>
  );
}

function Section({ icon, title, desc, action, children }: { icon: ReactNode; title: string; desc?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-tight">
            <span className="text-text-muted">{icon}</span>
            {title}
          </h2>
          {desc && <p className="mt-0.5 text-[13px] text-text-subtle">{desc}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/** 차례로 떠오르며 나타남 */
function Appear({ i, className, children }: { i: number; className?: string; children: ReactNode }) {
  return (
    <motion.li
      className={className}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring.smooth, delay: Math.min(i, 8) * 0.025 }}
    >
      {children}
    </motion.li>
  );
}

function CardSkeletons() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-[236px] animate-pulse rounded-2xl border border-border bg-surface" />
      ))}
    </div>
  );
}

function Empty({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
        <Compass className="size-4" />
      </span>
      <p className="mt-3 text-[14px] font-medium">{title}</p>
      <p className="mt-1 text-[13px] text-text-subtle">{desc}</p>
    </div>
  );
}
