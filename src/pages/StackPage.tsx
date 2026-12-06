import { motion } from 'motion/react';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { Swap } from '@/components/ui/Swap';
import { CancelDeletionButton, deletionDate, TimeLeft } from '@/features/stacks/deletion';
import { useStackParts } from '@/features/stacks/home/parts';
import { useMarkStackRead, useMyRole, useStack } from '@/features/stacks/queries';
import type { StackRole, StackSummary } from '@/features/stacks/types';
import { useSignals, WidgetListContext } from '@/features/widgets/links';
import { useHomeEntry } from '@/features/home/api';
import { WelcomeCard } from '@/features/stacks/WelcomeCard';
import { PostsWidget } from '@/features/widgets/posts/PostsWidget';
import { ChatRoom } from '@/features/chat/ChatRoom';
import { cn } from '@/lib/cn';
import { useRecordVisit } from '@/features/widgets/profile/profileConfig';
import { spring } from '@/lib/motion';
import { NotFoundPage } from './NotFoundPage';
import { useStackTitle } from '@/hooks/usePageTitle';
import { useBoards } from '@/features/stacks/boards/api';
import { specialOf } from '@/features/widgets/boards/boardsConfig';

// 홈은 글 에디터를 쓰므로 필요할 때 불러옴 (첫 접속을 가볍게)
const loadHome = () => import('@/features/home/HomeView');
const HomeView = lazy(() => loadHome().then((m) => ({ default: m.HomeView })));

/**
 * Stack 첫 화면 (정해진 배치).
 * - 사이드바(앱 사이드바가 Stack 메뉴로 바뀜): 나가기 · 설정 · 검색 · 가입 · 글쓰기 · 게시판
 * - 사이드바에 검색 · 글쓰기도 (휴대폰은 하단 Stack 탭으로 여는 서랍)
 * - 본문: 글 목록 (상자 없이, 내려가면 이어서)
 * 게시판 고르기 · 검색어는 글 목록에 바로 이어짐. 삭제 예정이면 모두에게 닫힌 화면.
 */
export function StackPage() {
  const { stackSlug } = useParams();
  const { data: stack, isPending } = useStack(stackSlug);
  const role = useMyRole(stackSlug);
  useStackTitle(stack?.name);
  // 들어오면 오늘 방문 기록 (내 정보의 방문 횟수)
  useRecordVisit(stack && !stack.deletionScheduledFor ? stack.id : undefined);

  if (isPending) return null;
  if (!stack) return <NotFoundPage />;
  return (
    <Swap id={stack.deletionScheduledFor ? 'closing' : 'home'} className="flex flex-1 flex-col" fill>
      {stack.deletionScheduledFor ? (
        <div className="grid flex-1 place-items-center px-5 py-16">
          <Closing stack={stack} role={role} />
        </div>
      ) : (
        <Home stack={stack} />
      )}
    </Swap>
  );
}

function Home({ stack }: { stack: StackSummary }) {
  const parts = useStackParts(stack);
  const picked = useSignals((s) => s.board[parts.nav.id]);
  const home = useHomeEntry(stack.id);
  // 탭 제목: 고른 게시판 · 기본 항목 (처음 항목(홈 · 없으면 전체 글)은 Stack 이름만)
  const boards = useBoards(stack.id).data?.boards;
  const first = home.show ? 'home' : 'all';
  const pickedLabel = !picked || picked === first ? null : (specialOf(picked)?.label ?? boards?.find((b) => b.id === picked)?.name);
  useStackTitle(stack.name, pickedLabel);
  // 들어와서 봤다고 기록 (사이드바 새 글 배지 · 피드 로고 줄의 점이 꺼짐. 나올 때도 한 번 더)
  useMarkStackRead(stack.id);
  // 홈이 보이는 Stack 이면 미리 받아 둠 (홈을 누르는 순간 바로 뜨게)
  useEffect(() => {
    if (home.show) void loadHome();
  }, [home.show]);
  // 주소에서 고를 항목(홈 · 게시판)을 정하기 전에는 비워 둠 (다른 목록이 잠깐 보였다 바뀌지 않게)
  if (picked === undefined) return null;
  const showHome = picked === 'home' && home.show;
  // 채팅방을 고르면 글 목록 대신 대화 (본문 높이에 꽉 맞춤, 입력 칸은 늘 아래)
  const chat = boards?.find((b) => b.id === picked && b.kind === 'chat');
  const view = chat ? `chat:${chat.id}` : showHome ? 'home' : 'posts';

  return (
    <WidgetListContext.Provider value={parts.list}>
      <div className={cn('mx-auto flex w-full max-w-[960px] flex-1 flex-col px-4 sm:px-6 lg:px-8', !chat && 'pb-16')}>
        {/* 새 멤버: 운영진이 쓴 환영 메시지 (확인하면 사라짐) */}
        <WelcomeCard stack={stack} />
        {/* 홈(꾸민 첫 화면) 또는 글 목록(상자 없이, 내려가면 이어서) */}
        <Rise i={0} className="grid min-h-[min(560px,64dvh)] flex-1 grid-cols-[minmax(0,1fr)] pt-4 lg:pt-6">
          <Swap id={view} className="flex flex-col" fill>
            {chat ? (
              <ChatRoom stack={stack} board={chat} />
            ) : showHome ? (
              <Suspense fallback={null}>
                <HomeView stack={stack} />
              </Suspense>
            ) : (
              <PostsWidget widget={parts.posts} />
            )}
          </Swap>
        </Rise>
      </div>
    </WidgetListContext.Provider>
  );
}

/** 처음 들어올 때 차례로 떠오름 */
function Rise({ i, className, children }: { i: number; className?: string; children: ReactNode }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.smooth, delay: 0.03 + i * 0.04 }}>
      {children}
    </motion.div>
  );
}

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 10, filter: 'blur(4px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } },
  transition: { ...spring.gentle, delay },
});

/** 삭제 예정 (3일 유예 중): 모두에게 닫힌 화면, 소유자는 취소 */
function Closing({ stack, role }: { stack: StackSummary; role: StackRole | null }) {
  return (
    <div className="flex max-w-md flex-col items-center text-center">
      <motion.span
        className="size-20 overflow-hidden rounded-[26%] text-3xl"
        initial={{ opacity: 0, scale: 0.9, filter: 'grayscale(0)' }}
        animate={{ opacity: 0.6, scale: 1, filter: 'grayscale(1)' }}
        transition={{ ...spring.gentle, delay: 0.05 }}
      >
        <StackAvatar name={stack.name} icon={stack.icon} />
      </motion.span>
      <motion.h2 {...rise(0.05)} className="mt-6 text-xl font-semibold tracking-tight">
        삭제 예정인 Stack 이에요
      </motion.h2>
      <motion.p {...rise(0.06)} className="mt-1.5 text-[15px] text-text-muted">
        <span className="font-medium text-text">{stack.name}</span> 은(는) <TimeLeft deadline={stack.deletionScheduledFor!} className="font-medium text-text" />{' '}
        뒤 완전히 삭제돼요.
      </motion.p>
      <motion.p {...rise(0.1)} className="mt-1 text-xs text-text-subtle">
        {deletionDate(stack.deletionScheduledFor!)} 삭제 예정
      </motion.p>
      {role === 'owner' && (
        <motion.div {...rise(0.11)} className="mt-6 flex gap-2">
          <CancelDeletionButton stack={stack} />
        </motion.div>
      )}
    </div>
  );
}
