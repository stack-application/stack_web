import { Activity, Check, Compass, FileText, Flame, Search, Sparkles, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { LoadMore, useDebounced } from '@/components/ui/LoadMore';
import { Select } from '@/components/ui/Select';
import { Swap } from '@/components/ui/Swap';
import { useMyStacks } from '@/features/stacks/queries';
import { compact, formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { useExplore, type ExploreSort, type ExploreStack } from './api';

const SORTS = [
  { value: 'popular' as ExploreSort, label: '인기순', icon: <Flame className="size-4" /> },
  { value: 'active' as ExploreSort, label: '활발한 순', icon: <Activity className="size-4" /> },
  { value: 'new' as ExploreSort, label: '새로운 순', icon: <Sparkles className="size-4" /> },
];

const JOIN_LABEL: Partial<Record<ExploreStack['joinMode'], string>> = {
  approval: '승인 후 가입',
  invite: '초대로만',
  closed: '가입 중단',
};

/** Stack 탐색 (/explore): 검색 · 정렬 · 카드 목록 (내려가면 이어서) */
export function ExplorePage() {
  const [sort, setSort] = useState<ExploreSort>('popular');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 250);
  const list = useExplore(sort, query);
  const mine = new Set((useMyStacks().data ?? []).map((s) => s.id));
  const stacks = list.data?.pages.flat() ?? [];
  const state = list.isPending ? 'loading' : list.isError ? 'error' : stacks.length ? 'list' : 'empty';

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Stack 탐색</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">새로운 Stack 을 찾아보세요.</p>

      <div className="mt-6 flex items-center gap-2">
        <label className="relative flex min-w-0 flex-1 items-center">
          <Search className="pointer-events-none absolute left-3 size-4 text-text-subtle" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={40}
            placeholder="이름 · 주소 · 소개로 찾기"
            aria-label="Stack 찾기"
            className="h-10 w-full rounded-xl border border-border bg-surface pr-9 pl-9 text-[14px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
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
                className="absolute right-2 grid size-6 place-items-center rounded-md text-text-subtle hover:bg-surface-2 hover:text-text"
              >
                <X className="size-3.5" />
              </motion.button>
            )}
          </AnimatePresence>
        </label>
        <Select label="정렬" menuLabel="정렬" value={sort} onChange={setSort} options={SORTS} size="md" width={180} placement="bottom-end" className="shrink-0" />
      </div>

      <div className="mt-5">
        <Swap id={`${sort}:${query}:${state}`}>
          {state === 'loading' ? (
            <div className="grid gap-3 sm:grid-cols-2" aria-busy>
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-[132px] animate-pulse rounded-2xl border border-border bg-surface" />
              ))}
            </div>
          ) : state === 'error' ? (
            <Empty title="Stack 목록을 불러오지 못했어요" desc="잠시 후 다시 시도해 주세요." />
          ) : state === 'empty' ? (
            query ? (
              <Empty title={`‘${query}’ 에 맞는 Stack 이 없어요`} desc="다른 검색어로 찾아 보세요." />
            ) : (
              <Empty title="아직 Stack 이 없어요" desc="첫 Stack 을 만들어 보세요." />
            )
          ) : (
            <>
              <ul className="grid gap-3 sm:grid-cols-2">
                {stacks.map((s, i) => (
                  <motion.li
                    key={s.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...spring.smooth, delay: Math.min(i % 24, 8) * 0.025 }}
                  >
                    <StackCard s={s} joined={mine.has(s.id)} />
                  </motion.li>
                ))}
              </ul>
              {list.hasNextPage && <LoadMore onReach={() => !list.isFetchingNextPage && void list.fetchNextPage()} />}
            </>
          )}
        </Swap>
      </div>
    </div>
  );
}

function StackCard({ s, joined }: { s: ExploreStack; joined: boolean }) {
  const join = JOIN_LABEL[s.joinMode];
  return (
    <Link
      to={`/s/${s.slug}`}
      className="group flex h-full flex-col gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-2/40"
    >
      <div className="flex items-center gap-3">
        <span className="size-11 shrink-0 overflow-hidden rounded-xl text-[17px]">
          <StackAvatar name={s.name} icon={s.icon} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold tracking-tight">{s.name}</p>
          <p className="truncate text-[12px] text-text-subtle">/s/{s.slug}</p>
        </div>
        {joined && (
          <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 text-[11px] font-medium text-accent">
            <Check className="size-3" />
            가입함
          </span>
        )}
      </div>
      <p className={cn('line-clamp-2 min-h-[2lh] text-[13px] leading-relaxed', s.description ? 'text-text-muted' : 'text-text-subtle')}>
        {s.description ?? '아직 소개가 없어요.'}
      </p>
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-subtle tabular-nums">
        <span className="inline-flex items-center gap-1">
          <Users className="size-3.5" />
          멤버 {compact(s.members)}
        </span>
        <span className="inline-flex items-center gap-1">
          <FileText className="size-3.5" />글 {compact(s.posts)}
        </span>
        {s.lastPostAt && (
          <span className="inline-flex items-center gap-1">
            <Activity className="size-3.5" />새 글 {formatPostDate(s.lastPostAt, 'relative')}
          </span>
        )}
        {join && <span className="ml-auto rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] text-text-muted">{join}</span>}
      </div>
    </Link>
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
