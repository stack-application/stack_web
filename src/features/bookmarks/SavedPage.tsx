import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, LogIn } from 'lucide-react';
import { Link } from 'react-router';
import { LoadMore } from '@/components/ui/LoadMore';
import { Swap } from '@/components/ui/Swap';
import { useAuth, useUserId } from '@/features/auth/session';
import { FeedCard } from '@/features/feed/FeedPage';
import { spring } from '@/lib/motion';
import { useSavedPosts } from './api';
import { usePageTitle } from '@/hooks/usePageTitle';

/** 저장한 글 (/saved): 최근에 저장한 것부터, 카드의 저장 버튼으로 바로 빼기 */
export function SavedPage() {
  usePageTitle('저장한 글');
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const list = useSavedPosts();
  const items = list.data?.pages.flat() ?? [];
  const state = !ready ? 'loading' : !uid ? 'guest' : list.isPending ? 'loading' : list.isError ? 'error' : items.length ? 'list' : 'empty';

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <h1 className="text-2xl font-semibold tracking-tight">저장한 글</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">나중에 볼 글을 모아 둬요. 나만 볼 수 있어요.</p>

      <div className="mt-6">
        <Swap id={state}>
          {state === 'loading' ? (
            <div className="flex flex-col gap-3" aria-busy>
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="h-[132px] animate-pulse rounded-2xl border border-border bg-surface" />
              ))}
            </div>
          ) : state === 'list' ? (
            <>
              <ul className="flex flex-col gap-3">
                <AnimatePresence initial={false}>
                  {items.map((p, i) => (
                    <motion.li
                      key={p.id}
                      layout="position"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0, transition: { ...spring.smooth, delay: Math.min(i % 20, 6) * 0.03 } }}
                      exit={{ opacity: 0, height: 0, marginBottom: -12, transition: spring.smooth }}
                    >
                      <FeedCard p={p} stack={p.stack} rank={null} saved />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              {list.hasNextPage && <LoadMore onReach={() => !list.isFetchingNextPage && void list.fetchNextPage()} />}
            </>
          ) : (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
              <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
                {state === 'guest' ? <LogIn className="size-4" /> : <Bookmark className="size-4" />}
              </span>
              <p className="mt-3 text-[14px] font-medium">
                {state === 'guest' ? '로그인하고 글을 저장해 보세요' : state === 'error' ? '저장한 글을 불러오지 못했어요' : '아직 저장한 글이 없어요'}
              </p>
              <p className="mt-1 text-[13px] text-text-subtle">
                {state === 'guest' ? '나중에 볼 글을 모아 둘 수 있어요.' : state === 'error' ? '잠시 후 다시 시도해 주세요.' : '글 아래의 ‘저장’ 을 누르면 여기에 모여요.'}
              </p>
              {state === 'guest' && (
                <Link to="/login" className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent hover:bg-accent-hover">
                  로그인
                </Link>
              )}
            </div>
          )}
        </Swap>
      </div>
    </div>
  );
}
