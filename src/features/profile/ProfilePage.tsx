import { Crown, Eye, FileText, Heart, ImageIcon, Layers, Link2, MessageSquare, MoreVertical, PenLine, ShieldCheck, UserRound } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { IconButton } from '@/components/ui/IconButton';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { toast } from '@/components/ui/Toaster';
import { StackAvatar } from '@/components/StackAvatar';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { LoadMore } from '@/components/ui/LoadMore';
import { Swap } from '@/components/ui/Swap';
import { useUserId } from '@/features/auth/session';
import { compact, formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { profileHref, useProfileComments, useProfilePosts, useProfileStacks, useProfileSummary, usePublicProfile, type ProfileComment, type ProfilePost } from './publicProfile';
import { ProfileActions } from './ProfileActions';
import { StackCard } from '@/features/explore/parts';
import { useRecentTitles } from '@/features/explore/api';
import { useMyStacks } from '@/features/stacks/queries';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * 프로필 (/u/:handle): 사진 · 이름 · 아이디 · 가입한 때 · 숫자 · 운영하는 Stack · 쓴 글 / 댓글 (내려가면 이어서).
 * 보는 사람이 읽을 수 있는 글 · 댓글만 (읽기 정책이 거름)
 */
export function ProfilePage() {
  const { handle } = useParams();
  const profile = usePublicProfile(handle);
  const p = profile.data;
  usePageTitle(p ? `${p.displayName} (@${p.handle})` : '프로필');
  const me = useUserId();
  const counts = useProfileSummary(p?.id).data;
  const stacks = useProfileStacks(p?.id).data ?? [];
  const [tab, setTab] = useState<Tab>('posts');
  const state = profile.isPending ? 'loading' : profile.isError ? 'error' : p ? 'ok' : 'none';

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <Swap id={state}>
        {state === 'loading' ? (
          <div className="flex items-center gap-4" aria-busy>
            <div className="size-20 animate-pulse rounded-full bg-surface" />
            <div className="flex flex-col gap-2">
              <div className="h-6 w-40 animate-pulse rounded-md bg-surface" />
              <div className="h-4 w-24 animate-pulse rounded-md bg-surface" />
            </div>
          </div>
        ) : state !== 'ok' ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
            <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
              <UserRound className="size-4" />
            </span>
            <p className="mt-3 text-[14px] font-medium">{state === 'error' ? '프로필을 불러오지 못했어요' : '없는 사용자예요'}</p>
            <p className="mt-1 text-[13px] text-text-subtle">{state === 'error' ? '잠시 후 다시 시도해 주세요.' : '아이디를 확인해 주세요.'}</p>
          </div>
        ) : (
          <>
            {/* 머리: 배너가 있으면 배너 + 사진이 아래에 걸쳐 앉음. 이름 · 아이디 · 가입은 사진 오른쪽, 버튼은 맨 오른쪽 (휴대폰도) */}
            {p!.bannerUrl && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={spring.smooth}
                className="overflow-hidden rounded-2xl bg-surface-2"
                style={{ aspectRatio: '3 / 1' }}
              >
                <img src={p!.bannerUrl} alt="" draggable={false} className="size-full object-cover" />
              </motion.div>
            )}
            <div className={cn('flex gap-4', p!.bannerUrl ? '-mt-10 items-start px-4' : 'items-center')}>
              <UserAvatar userId={p!.id} name={p!.displayName} url={p!.avatarUrl} className={cn('size-20 shrink-0 text-[30px]', p!.bannerUrl && 'ring-4 ring-bg')} />
              {/* 배너가 있으면 배너 바로 아래부터 (겹치지 않게) */}
              <div className={cn('flex min-w-0 flex-1 items-start gap-3', p!.bannerUrl && 'pt-12')}>
                <div className="min-w-0 flex-1">
                  <h1 className="flex min-w-0 text-2xl leading-tight font-semibold tracking-tight">
                    <NameTag userId={p!.id} name={p!.displayName} title />
                  </h1>
                  <p className="mt-0.5 truncate text-[14px] text-text-muted">@{p!.handle}</p>
                  <p className="mt-1 text-[12.5px] text-text-subtle">{formatJoined(p!.createdAt)} 가입</p>
                </div>
                {me === p!.id ? <OwnMenu handle={p!.handle} /> : me && <ProfileActions person={{ id: p!.id, handle: p!.handle, name: p!.displayName, avatarUrl: p!.avatarUrl }} />}
              </div>
            </div>

            {/* 소개: 이름 줄 아래 전체 폭 (쓴 줄바꿈 그대로) */}
            <AnimatePresence initial={false}>
              {p!.bio && (
                <motion.div
                  key="bio"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="overflow-hidden"
                >
                  <Swap id={p!.bio}>
                    <p className="pt-4 text-[14.5px] leading-relaxed break-words whitespace-pre-line text-text">{p!.bio}</p>
                  </Swap>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 숫자: 칸마다 둥근 카드 (아이콘 · 숫자 · 이름). 휴대폰 2칸 × 2줄, 넓으면 4칸 한 줄 */}
            <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat icon={<FileText className="size-4" />} label="글" value={counts?.posts} />
              <Stat icon={<MessageSquare className="size-4" />} label="댓글" value={counts?.comments} />
              <Stat icon={<Heart className="size-4" />} label="받은 좋아요" value={counts?.likes} />
              <Stat icon={<Layers className="size-4" />} label="운영하는 Stack" value={counts?.stacks} />
            </dl>

            <Tabs value={tab} onChange={setTab} />
            <Swap id={tab} className="mt-3">
              {tab === 'posts' ? <Posts userId={p!.id} /> : tab === 'comments' ? <Comments userId={p!.id} /> : <Stacks stacks={stacks} />}
            </Swap>
          </>
        )}
      </Swap>
    </div>
  );
}

const formatJoined = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
};

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number | undefined }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-text-muted">{icon}</span>
      <div className="flex min-w-0 flex-col">
        <dd className="text-[17px] leading-tight font-semibold tabular-nums">{value === undefined ? '–' : <AnimatedNumber value={value} />}</dd>
        <dt className="order-last truncate text-[12px] text-text-muted">{label}</dt>
      </div>
    </div>
  );
}

/** 내 프로필: 세로 점 세 개 버튼 → 프로필 고치기 · 링크 복사 */
function OwnMenu({ handle }: { handle: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  return (
    <>
      <IconButton ref={ref} aria-label="더 보기" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="size-9 shrink-0 text-text-muted">
        <MoreVertical className="size-4" />
      </IconButton>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} placement="bottom-end" label="내 프로필 메뉴" width={200}>
        <MenuItem
          icon={<PenLine className="size-4" />}
          onSelect={() => {
            setOpen(false);
            navigate('/settings');
          }}
        >
          프로필 고치기
        </MenuItem>
        <MenuItem
          icon={<Link2 className="size-4" />}
          onSelect={() => {
            setOpen(false);
            navigator.clipboard.writeText(`${location.origin}${profileHref(handle)}`).then(
              () => toast('프로필 링크를 복사했어요', 'success'),
              () => toast('복사하지 못했어요', 'danger'),
            );
          }}
        >
          프로필 링크 복사
        </MenuItem>
      </Menu>
    </>
  );
}

type Tab = 'posts' | 'comments' | 'stacks';
function Tabs({ value, onChange }: { value: Tab; onChange: (v: Tab) => void }) {
  const id = useId();
  const tabs = [
    { v: 'posts' as const, label: '쓴 글', icon: <FileText className="size-3.5" /> },
    { v: 'comments' as const, label: '댓글', icon: <MessageSquare className="size-3.5" /> },
    { v: 'stacks' as const, label: 'Stack', icon: <Layers className="size-3.5" /> },
  ];
  return (
    // 탭 안쪽 여백만큼 왼쪽으로 → 첫 탭 글자가 위 내용과 같은 선에서 시작. 밑줄 선은 원래 폭 그대로
    <div role="tablist" aria-label="프로필 내용" className="relative mt-7 -ml-3 flex gap-1 after:absolute after:inset-x-0 after:bottom-0 after:left-3 after:h-px after:bg-border">
      {tabs.map((t) => (
        <button
          key={t.v}
          type="button"
          role="tab"
          aria-selected={value === t.v}
          onClick={() => onChange(t.v)}
          className={cn('relative inline-flex h-10 items-center gap-1.5 px-3 text-[14px] font-medium transition-colors', value === t.v ? 'text-text' : 'text-text-muted hover:text-text')}
        >
          {t.icon}
          {t.label}
          {value === t.v && <motion.span layoutId={`${id}-tab`} transition={spring.snappy} className="absolute inset-x-3 bottom-0 z-10 h-0.5 rounded-full bg-accent" />}
        </button>
      ))}
    </div>
  );
}

function Posts({ userId }: { userId: string }) {
  const list = useProfilePosts(userId);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <List
      loading={list.isPending}
      empty={!items.length}
      emptyText="아직 쓴 글이 없어요"
      more={list.hasNextPage ? () => !list.isFetchingNextPage && void list.fetchNextPage() : undefined}
    >
      {items.map((p, i) => (
        <Row key={p.id} i={i}>
          <PostRow p={p} />
        </Row>
      ))}
    </List>
  );
}

function Comments({ userId }: { userId: string }) {
  const list = useProfileComments(userId);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <List
      loading={list.isPending}
      empty={!items.length}
      emptyText="아직 단 댓글이 없어요"
      more={list.hasNextPage ? () => !list.isFetchingNextPage && void list.fetchNextPage() : undefined}
    >
      {items.map((c, i) => (
        <Row key={c.id} i={i}>
          <CommentRow c={c} />
        </Row>
      ))}
    </List>
  );
}

/** Stack 탭: 운영하는 Stack (주인 · 운영진) — 탐색과 같은 카드 */
function Stacks({ stacks }: { stacks: NonNullable<ReturnType<typeof useProfileStacks>['data']> }) {
  const mine = new Set((useMyStacks().data ?? []).map((s) => s.id));
  const recent = useRecentTitles(stacks.map((x) => x.stack.id)).data;
  if (!stacks.length) return <p className="py-12 text-center text-[13px] text-text-subtle">운영하는 Stack 이 없어요</p>;
  return (
    <ul className="grid gap-3 pt-1 sm:grid-cols-2">
      {stacks.map(({ stack, role }, i) => (
        <motion.li key={stack.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.smooth, delay: Math.min(i, 8) * 0.03 }} className="relative">
          <StackCard s={stack} joined={mine.has(stack.id)} recent={recent?.get(stack.id)} />
          {/* 이 사람의 역할 */}
          <span className={cn('pointer-events-none absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium backdrop-blur-md', role === 'owner' ? 'bg-bg/80 text-accent' : 'bg-bg/80 text-text-muted')}>
            {role === 'owner' ? <Crown className="size-3" /> : <ShieldCheck className="size-3" />}
            {role === 'owner' ? '주인' : '운영진'}
          </span>
        </motion.li>
      ))}
    </ul>
  );
}

function List({ loading, empty, emptyText, more, children }: { loading: boolean; empty: boolean; emptyText: string; more?: () => void; children: ReactNode }) {
  if (loading)
    return (
      <div className="flex flex-col gap-2" aria-busy>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[84px] animate-pulse rounded-xl bg-surface" />
        ))}
      </div>
    );
  if (empty) return <p className="py-12 text-center text-[13px] text-text-subtle">{emptyText}</p>;
  return (
    <>
      <ul className="flex flex-col">{children}</ul>
      {more && <LoadMore onReach={more} />}
    </>
  );
}

function Row({ i, children }: { i: number; children: ReactNode }) {
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.smooth, delay: Math.min(i % 20, 6) * 0.03 }} className="border-b border-border last:border-b-0">
      {children}
    </motion.li>
  );
}

function StackChip({ stack }: { stack: ProfilePost['stack'] }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-text-muted">
      <span className="size-4 shrink-0 overflow-hidden rounded-[5px] text-[9px]">
        <StackAvatar name={stack.name} icon={stack.icon} />
      </span>
      <span className="truncate">{stack.name}</span>
    </span>
  );
}

function PostRow({ p }: { p: ProfilePost }) {
  return (
    <Link to={`/s/${p.stack.slug}/p/${p.id}`} className="-mx-3 flex gap-4 rounded-xl px-3 py-3.5 transition-colors hover:bg-surface-2/50">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-text-subtle">
          <StackChip stack={p.stack} />
          {p.board && (
            <>
              <span aria-hidden>·</span>
              <span className="truncate">{p.board}</span>
            </>
          )}
          <span aria-hidden>·</span>
          <span className="shrink-0 tabular-nums">{formatPostDate(p.createdAt, 'relative')}</span>
        </div>
        <p className="mt-1 truncate text-[15px] font-semibold tracking-tight">{p.title}</p>
        {p.excerpt && <p className="mt-0.5 line-clamp-1 text-[13.5px] text-text-muted">{p.excerpt}</p>}
        <div className="mt-1.5 flex items-center gap-3 text-[12px] text-text-subtle tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Heart className="size-3.5" />
            {compact(p.likes)}
          </span>
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="size-3.5" />
            {compact(p.comments)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Eye className="size-3.5" />
            {compact(p.views)}
          </span>
        </div>
      </div>
      {p.thumbUrl && <img src={p.thumbUrl} alt="" loading="lazy" draggable={false} className="size-[72px] shrink-0 self-center rounded-xl border border-border object-cover" />}
    </Link>
  );
}

function CommentRow({ c }: { c: ProfileComment }) {
  return (
    <Link to={`/s/${c.stack.slug}/p/${c.post.id}`} className="-mx-3 block rounded-xl px-3 py-3.5 transition-colors hover:bg-surface-2/50">
      <p className="line-clamp-2 text-[14px] leading-relaxed">
        {c.excerpt || (
          <span className="inline-flex items-center gap-1 text-text-subtle">
            <ImageIcon className="size-3.5" />
            (사진)
          </span>
        )}
      </p>
      <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[12px] text-text-subtle">
        <StackChip stack={c.stack} />
        <span aria-hidden>·</span>
        <FileText className="size-3 shrink-0" aria-label="글" />
        <span className="min-w-0 truncate">{c.post.title}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0 tabular-nums">{formatPostDate(c.createdAt, 'relative')}</span>
        {c.likes > 0 && (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 pl-2 tabular-nums">
            <Heart className="size-3.5" />
            {compact(c.likes)}
          </span>
        )}
      </div>
    </Link>
  );
}
