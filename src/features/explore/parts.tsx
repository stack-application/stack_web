import { useQueryClient } from '@tanstack/react-query';
import { Activity, Check, Eye, FileText, Heart, MessageSquare, TrendingUp, UserPlus, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { joinStack } from '@/features/stacks/members/api';
import { compact, formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import type { ExplorePost, ExploreStack } from './api';

/** 탐색 · 피드에서 같이 쓰는 조각들 */

const JOIN_LABEL: Partial<Record<ExploreStack['joinMode'], string>> = {
  approval: '승인 후 가입',
  invite: '초대로만',
  closed: '가입 중단',
};

/** 배너 자리: 배너가 있으면 사진(GIF 도), 없으면 로고 색을 옅게 깐 판 */
export function BannerArea({ s }: { s: ExploreStack }) {
  return (
    <div
      className="relative aspect-[3/1] overflow-hidden"
      style={{ background: `color-mix(in srgb, ${s.icon.color} 22%, var(--c-surface-2))` }}
    >
      {s.banner && <img src={s.banner} alt="" loading="lazy" draggable={false} className="size-full object-cover" />}
    </div>
  );
}

/** Stack 카드: 배너 · 로고 · 이름 · 소개 · 숫자 · (있으면) 최근 글 · 가입 */
export function StackCard({ s, joined, recent }: { s: ExploreStack; joined: boolean; recent?: { id: string; title: string; createdAt: string }[] }) {
  const join = JOIN_LABEL[s.joinMode];
  return (
    <Link
      to={`/s/${s.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-colors hover:border-border-strong"
    >
      <BannerArea s={s} />
      <div className="flex flex-1 flex-col px-4 pb-4">
        {/* 배너에 걸쳐 앉는 로고 · 가입 버튼: 카드 바탕색 띠를 둘러 배너와 떼어 보이게 (relative → 배너보다 위에 그려져 띠가 가려지지 않음) */}
        <div className="-mt-6 flex items-end justify-between gap-2">
          <span className="relative size-12 shrink-0 overflow-hidden rounded-xl text-[19px] ring-4 ring-surface">
            <StackAvatar name={s.name} icon={s.icon} />
          </span>
          <JoinButton s={s} joined={joined} onBanner />
        </div>
        <p className="mt-2.5 truncate text-[15px] font-semibold tracking-tight">{s.name}</p>
        <p className={cn('mt-1 line-clamp-2 min-h-[2lh] text-[13px] leading-relaxed', s.description ? 'text-text-muted' : 'text-text-subtle')}>
          {s.description ?? '아직 소개가 없어요.'}
        </p>
        {recent && recent.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3">
            {recent.map((r) => (
              <li key={r.id} className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-text-muted">
                <FileText className="size-3.5 shrink-0 text-text-subtle" />
                <span className="min-w-0 truncate">{r.title}</span>
                <span className="ml-auto shrink-0 pl-2 text-[11.5px] text-text-subtle tabular-nums">{formatPostDate(r.createdAt, 'relative')}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-[12px] text-text-subtle tabular-nums">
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
      </div>
    </Link>
  );
}

/**
 * 카드의 가입: 가입했으면 표시만, 누구나 가입하는 Stack 이면 그 자리에서 가입.
 * 승인 · 초대 Stack 은 들어가서 (질문에 답해야 할 수 있어서)
 */
export function JoinButton({ s, joined, onBanner = false }: { s: ExploreStack; joined: boolean; /** 배너에 걸침: 카드 바탕색 띠 + 비치지 않는 바탕 */ onBanner?: boolean }) {
  const uid = useUserId();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const state = joined ? 'joined' : uid && s.joinMode === 'open' ? 'join' : 'none';
  return (
    <Swap id={state} className="relative pb-0.5">
      {state === 'joined' ? (
        // 옅은 포인트 색이 배너에 비치지 않게 카드 바탕을 깔고 그 위에
        <span className={cn('inline-flex rounded-full', onBanner && 'bg-surface ring-4 ring-surface')}>
          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[12px] font-medium text-accent">
            <Check className="size-3.5" />
            가입함
          </span>
        </span>
      ) : state === 'join' ? (
        <button
          type="button"
          disabled={busy}
          onClick={async (e) => {
            e.preventDefault();
            e.stopPropagation();
            setBusy(true);
            try {
              await joinStack(s.id, null);
              await qc.invalidateQueries({ queryKey: ['stacks'] });
              void qc.invalidateQueries({ queryKey: ['explore'] });
              toast(`‘${s.name}’ 멤버가 됐어요`, 'success');
            } catch (err) {
              toast((err as Error).message, 'danger');
            } finally {
              setBusy(false);
            }
          }}
          className={cn(
            'inline-flex h-7 items-center gap-1 rounded-full bg-accent px-3 text-[12px] font-medium text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60',
            onBanner && 'ring-4 ring-surface',
          )}
        >
          <UserPlus className="size-3.5" />
          가입
        </button>
      ) : (
        <span />
      )}
    </Swap>
  );
}

/** 인기 글 한 줄: 순위 · Stack · 제목 · 숫자 */
export function PopularPost({ p, rank }: { p: ExplorePost; rank: number }) {
  return (
    <Link to={`/s/${p.stack.slug}/p/${p.id}`} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2/60">
      <span className={cn('w-5 shrink-0 text-center text-[15px] font-bold tabular-nums', rank <= 3 ? 'text-accent' : 'text-text-subtle')}>{rank}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14.5px] font-medium">{p.title}</p>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-text-subtle tabular-nums">
          <span className="size-4 shrink-0 overflow-hidden rounded-[5px] text-[9px]">
            <StackAvatar name={p.stack.name} icon={p.stack.icon} />
          </span>
          <span className="min-w-0 truncate text-text-muted">{p.stack.name}</span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-2.5 pl-2">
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
          </span>
        </div>
      </div>
    </Link>
  );
}

/** Stack 한 줄 (작게): 로고 · 이름 · 소개(없으면 생긴 때) · 가입 */
export function StackRow({ s, joined }: { s: ExploreStack; joined: boolean }) {
  return (
    <Link to={`/s/${s.slug}`} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 transition-colors hover:border-border-strong">
      <span className="size-10 shrink-0 overflow-hidden rounded-xl text-[16px]">
        <StackAvatar name={s.name} icon={s.icon} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold tracking-tight">{s.name}</p>
        <p className="truncate text-[12.5px] text-text-subtle">{s.description ?? `${formatPostDate(s.createdAt, 'relative')} 생겼어요`}</p>
      </div>
      <JoinButton s={s} joined={joined} />
    </Link>
  );
}

/** 섹션 머리: 아이콘 · 제목 · 설명 + 오른쪽(정렬 · 더 보기) — 탐색 · 피드가 같이 씀 */
export function Section({
  icon,
  title,
  desc,
  action,
  more,
  children,
}: {
  icon: ReactNode;
  title: string;
  desc?: string;
  action?: ReactNode;
  /** 오른쪽 '더 보기' 주소 */
  more?: string;
  children: ReactNode;
}) {
  const right =
    action ??
    (more && (
      <Link to={more} className="text-[12.5px] text-text-subtle transition-colors hover:text-text">
        더 보기
      </Link>
    ));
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
        {right && <div className="shrink-0">{right}</div>}
      </div>
      {children}
    </section>
  );
}

/** 차례로 떠오르며 나타남 (목록 한 줄) */
export function Appear({ i, className, children }: { i: number; className?: string; children: ReactNode }) {
  return (
    <motion.li className={className} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.smooth, delay: Math.min(i, 8) * 0.025 }}>
      {children}
    </motion.li>
  );
}

/** 지금 인기 글 (탐색 · 피드 공용). columns 1 = 좁은 옆 칸 */
export function PopularPosts({ posts, columns = 2, more }: { posts: ExplorePost[]; columns?: 1 | 2; more?: string }) {
  if (!posts.length) return null;
  return (
    <Section icon={<TrendingUp className="size-4" />} title="지금 인기 글" desc="좋아요 · 댓글이 많은 글" more={more}>
      <ol className={cn('[&>li]:min-w-0', columns === 2 ? 'grid gap-x-6 sm:grid-cols-2' : 'flex flex-col')}>
        {posts.map((p, i) => (
          <Appear key={p.id} i={i}>
            <PopularPost p={p} rank={i + 1} />
          </Appear>
        ))}
      </ol>
    </Section>
  );
}
