import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ExternalLink, Eye, EyeOff, Flag, Trash2, UserX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Select';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { moderate, reasonLabel, resolveReports, suspendUser, useReports, type ReportGroup, type ReportStatus } from './api';

const STATUS = [
  { value: 'open' as ReportStatus, label: '처리 전' },
  { value: 'resolved' as ReportStatus, label: '처리함' },
  { value: 'dismissed' as ReportStatus, label: '문제없음' },
];
const TYPE_LABEL = { post: '글', comment: '댓글', stack: 'Stack', user: '사람', message: '메시지' } as const;
const ACTION_LABEL: Record<string, string> = {
  hidden: '가림',
  unhidden: '다시 보이게 함',
  deleted: '지움',
  stack_deletion: 'Stack 삭제 예약',
  none: '조치 없음',
  suspended: '이용 제한',
};

/**
 * 신고 목록과 처리 (대상별로 묶음).
 * stackId: 그 Stack 의 글 · 댓글 신고 (Stack 설정) / null: 모든 신고 (사이트 운영자)
 */
export function ReportsPanel({ stackId, siteAdmin }: { stackId: string | null; siteAdmin: boolean }) {
  const [status, setStatus] = useState<ReportStatus>('open');
  const list = useReports(stackId, status);
  const groups = list.data ?? [];
  // 이미 받은 목록이 있으면 새로 받다 실패해도 그대로 보여 줌
  const state = list.data ? (groups.length ? 'list' : 'empty') : list.isError ? 'error' : 'loading';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] text-text-muted">
          {status === 'open' ? '신고된 내용을 확인하고 가리거나 지울 수 있어요. 신고한 사람은 밝혀지지 않아요.' : '처리한 신고예요.'}
        </p>
        <Select label="신고 상태" value={status} onChange={setStatus} options={STATUS} placement="bottom-end" width={160} className="shrink-0" />
      </div>
      <Swap id={`${status}:${state}`}>
        {state === 'loading' ? (
          <div className="flex flex-col gap-3" aria-busy>
            {[0, 1].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-2xl border border-border bg-surface" />
            ))}
          </div>
        ) : state === 'error' ? (
          <Empty text="신고를 불러오지 못했어요." />
        ) : state === 'empty' ? (
          <Empty text={status === 'open' ? '처리할 신고가 없어요.' : '아직 없어요.'} />
        ) : (
          <ul className="flex flex-col gap-3">
            <AnimatePresence initial={false}>
              {groups.map((g) => (
                <motion.li
                  key={`${g.targetType}:${g.targetId}`}
                  layout="position"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginTop: -12 }}
                  transition={spring.smooth}
                  className="overflow-hidden"
                >
                  <ReportCard g={g} open={status === 'open'} siteAdmin={siteAdmin} showStack={!stackId} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Swap>
    </div>
  );
}

function ReportCard({ g, open, siteAdmin, showStack }: { g: ReportGroup; open: boolean; siteAdmin: boolean; showStack: boolean }) {
  const qc = useQueryClient();
  const [details, setDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'suspend' | null>(null);
  const s = g.snapshot;
  // 보러 가기: Stack · 글 · (사람 · 메시지는 그 사람 프로필)
  const href =
    g.targetType === 'user' || g.targetType === 'message'
      ? s.handle
        ? `/u/${s.handle}`
        : null
      : !g.stack
        ? null
        : g.targetType === 'stack'
          ? `/s/${g.stack.slug}`
          : s.post_id && g.state.exists !== false
            ? `/s/${g.stack.slug}/p/${s.post_id}`
            : null;
  const run = async (fn: () => Promise<void>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      toast(done, 'success');
      setConfirm(null);
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  const gone = !g.state.exists;

  return (
    <article className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
        <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-medium text-text-muted">{TYPE_LABEL[g.targetType]}</span>
        {showStack && g.stack && <span className="truncate text-text-muted">{g.stack.name}</span>}
        <span className="inline-flex items-center gap-1 rounded-md bg-danger/10 px-1.5 py-0.5 font-medium text-danger">
          <Flag className="size-3" />
          신고 {g.count}건
        </span>
        {g.state.suspended && <span className="rounded-md bg-warning/15 px-1.5 py-0.5 font-medium text-warning">이용 제한 중</span>}
        {g.state.hidden && <span className="rounded-md bg-warning/15 px-1.5 py-0.5 font-medium text-warning">가려짐</span>}
        {gone && <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-text-subtle">{g.targetType === 'stack' ? '삭제 예정' : '지워짐'}</span>}
        {!open && g.action && <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-text-subtle">{ACTION_LABEL[g.action] ?? g.action}</span>}
        <span className="ml-auto text-text-subtle tabular-nums">{formatPostDate(g.last, 'relative')}</span>
      </div>

      {/* 신고할 때의 내용 */}
      <div className="mt-3 rounded-xl bg-bg px-3.5 py-3">
        {s.title && <p className="truncate text-[14px] font-medium">{g.targetType === 'comment' ? `「${s.title}」의 댓글` : s.title}</p>}
        {s.excerpt ? (
          <p className="mt-0.5 line-clamp-3 text-[13px] whitespace-pre-line text-text-muted">{s.excerpt}</p>
        ) : (
          <p className="mt-0.5 text-[13px] text-text-subtle">{g.targetType === 'stack' ? '(소개 없음)' : g.targetType === 'user' ? '' : '(글자 없이 사진만 있는 내용)'}</p>
        )}
        <p className="mt-1.5 text-[12px] text-text-subtle">
          {g.targetType === 'stack' ? '주인' : g.targetType === 'user' ? '신고된 사람' : g.targetType === 'message' ? '보낸 사람' : '작성자'}: {s.author_name ?? '(탈퇴한 사용자)'}
        </p>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1">
        {g.reasons.map((r) => (
          <span key={r} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text-muted">
            {reasonLabel(r)}
          </span>
        ))}
      </div>

      {/* 신고 하나하나 (사유 · 내용) */}
      <button
        type="button"
        onClick={() => setDetails((v) => !v)}
        aria-expanded={details}
        className="mt-2 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
      >
        신고 내용 {g.items.length}개
        <ChevronDown className={cn('size-3.5 transition-transform', details && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {details && (
          <motion.ul
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring.smooth}
            className="overflow-hidden"
          >
            {g.items.map((i) => (
              <li key={i.id} className="mt-1.5 rounded-lg border border-border px-3 py-2 text-[12px]">
                <p className="flex items-center gap-1.5">
                  <span className="font-medium">{reasonLabel(i.reason)}</span>
                  <span className="text-text-subtle">· {i.reporter} · {formatPostDate(i.createdAt, 'relative')}</span>
                </p>
                {i.detail && <p className="mt-0.5 whitespace-pre-line text-text-muted">{i.detail}</p>}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      {/* 처리 */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
        {href && (
          <Link
            to={href}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <ExternalLink className="size-3.5" />
            보러 가기
          </Link>
        )}
        {open && (
          <>
            {(g.targetType === 'post' || g.targetType === 'comment') && !gone && (
              <Button
                className="h-8 px-2.5 text-[12px]"
                icon={g.state.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                disabled={busy}
                onClick={() =>
                  void run(
                    () => moderate(qc, g.targetType, g.targetId, g.state.hidden ? 'unhide' : 'hide'),
                    g.state.hidden ? '다시 보이게 했어요.' : '가렸어요. 작성자와 운영진에게만 보여요.',
                  )
                }
              >
                {g.state.hidden ? '다시 보이게' : '가리기'}
              </Button>
            )}
            {!gone && g.targetType !== 'user' && (g.targetType === 'post' || g.targetType === 'comment' || siteAdmin) && (
              <Button className="h-8 px-2.5 text-[12px]" variant="ghost" icon={<Trash2 className="size-3.5" />} disabled={busy} onClick={() => setConfirm('delete')}>
                {g.targetType === 'stack' ? 'Stack 삭제 예약' : '지우기'}
              </Button>
            )}
            {siteAdmin && s.author_id && (
              <Button className="h-8 px-2.5 text-[12px]" variant="ghost" icon={<UserX className="size-3.5" />} disabled={busy} onClick={() => setConfirm('suspend')}>
                이용 제한
              </Button>
            )}
            <span className="ml-auto flex gap-1.5">
              <Button
                className="h-8 px-2.5 text-[12px]"
                variant="ghost"
                disabled={busy}
                onClick={() => void run(() => resolveReports(qc, g.targetType, g.targetId, 'dismissed'), '문제없음으로 닫았어요.')}
              >
                문제없음
              </Button>
              <Button
                className="h-8 px-2.5 text-[12px]"
                variant="primary"
                disabled={busy}
                onClick={() => void run(() => resolveReports(qc, g.targetType, g.targetId, 'resolved'), '처리함으로 닫았어요.')}
              >
                처리함
              </Button>
            </span>
          </>
        )}
      </div>

      <Dialog
        open={confirm === 'delete'}
        onClose={() => !busy && setConfirm(null)}
        title={g.targetType === 'stack' ? 'Stack 을 삭제 예약할까요?' : `${TYPE_LABEL[g.targetType]}을 지울까요?`}
        description={g.targetType === 'stack' ? '3일 뒤 완전히 지워져요. 그 전에는 주인이 취소할 수 있어요.' : '지운 내용은 되돌릴 수 없어요. 되돌릴 수 있게 하려면 "가리기"를 쓰세요.'}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)} disabled={busy}>
            취소
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => void run(() => moderate(qc, g.targetType, g.targetId, 'delete'), g.targetType === 'stack' ? '삭제를 예약했어요.' : '지웠어요.')}
          >
            {g.targetType === 'stack' ? '삭제 예약' : '지우기'}
          </Button>
        </div>
      </Dialog>
      {s.author_id && (
        <SuspendDialog
          open={confirm === 'suspend'}
          name={s.author_name ?? '이 사용자'}
          onClose={() => !busy && setConfirm(null)}
          onSubmit={(days, reason) =>
            run(async () => {
              await suspendUser(qc, s.author_id!, days, reason);
            }, `${s.author_name ?? '사용자'}님을 이용 제한했어요.`)
          }
        />
      )}
    </article>
  );
}

const DAYS = [
  { value: '1', label: '1일' },
  { value: '3', label: '3일' },
  { value: '7', label: '7일' },
  { value: '30', label: '30일' },
  { value: '365', label: '1년' },
  { value: '3650', label: '영구 (10년)' },
];

/** 이용 제한: 기간 · 사유 (사이트 운영자) */
export function SuspendDialog({
  open,
  name,
  onClose,
  onSubmit,
}: {
  open: boolean;
  name: string;
  onClose: () => void;
  onSubmit: (days: number, reason: string) => Promise<void>;
}) {
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={`${name}님 이용 제한`} description="기간 동안 글 · 댓글 · 좋아요 · 가입 등 모든 쓰기가 막혀요. 읽기는 할 수 있어요.">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span className="text-text-muted">기간</span>
          <Select label="이용 제한 기간" value={days} onChange={setDays} options={DAYS} size="md" placement="bottom-end" width={160} />
        </div>
        <label className="flex flex-col gap-1.5 text-[13px]">
          <span className="text-text-muted">사유 (본인에게 보여요)</span>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 300))}
            placeholder="예: 광고 도배"
            className="h-10 rounded-lg border border-border-strong bg-bg px-3 text-[14px] outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSubmit(Number(days), reason);
              } finally {
                setBusy(false);
              }
            }}
          >
            이용 제한
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-border-strong px-6 py-12 text-center text-[13px] text-text-subtle">{text}</p>;
}
