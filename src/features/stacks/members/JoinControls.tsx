import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/cn';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { DoorOpen, Lock, LogIn, LogOut, MoreHorizontal, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { IconButton } from '@/components/ui/IconButton';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { Pop, Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { signInWithGoogle } from '@/features/auth/api';
import { useUserId } from '@/features/auth/session';
import type { JoinQuestion, StackSummary } from '../types';
import { answered, emptyValue, JoinQuestionField, type JoinValue } from './JoinQuestionField';
import { cancelJoinRequest, joinStack, leaveStack, refreshMembers, useMyStatus } from './api';

/**
 * Stack 헤더 오른쪽: 가입 · 가입 신청 · 신청 취소 · (멤버) 나가기.
 * 가입 방식(누구나 / 승인 후 / 초대로만 / 가입 중단)과 내 상태에 따라 바뀐다.
 */
/** block: 사이드바처럼 한 줄을 꽉 채움 (아래 글쓰기 버튼과 같은 폭 · 높이) */
export function JoinControls({ stack, block = false }: { stack: StackSummary; block?: boolean }) {
  const uid = useUserId();
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const status = useMyStatus(stack.id);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  if (stack.deletionScheduledFor) return null;
  const s = status.data;
  const state = !uid ? 'guest' : status.isPending ? 'loading' : s?.role ? 'member' : s?.banned ? 'banned' : s?.requested ? 'requested' : stack.joinMode;

  const done = async (msg: string) => {
    refreshMembers(qc, stack.id);
    await qc.invalidateQueries({ queryKey: ['stacks'] });
    toast(msg, 'success');
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const join = (answers?: Record<string, JoinValue>) =>
    run(async () => {
      const r = await joinStack(stack.id, answers ?? null);
      setAsking(false);
      await done(r === 'requested' ? '가입을 신청했어요. 운영진이 확인하면 멤버가 돼요.' : `‘${stack.name}’ 멤버가 됐어요`);
    });

  return (
    <>
      <Swap id={state} inline={!block}>
        {state === 'guest' ? (
          <SmallButton block={block} icon={<LogIn className="size-3.5" />} onClick={() => void signInWithGoogle(pathname)}>
            로그인하고 가입
          </SmallButton>
        ) : state === 'loading' ? (
          <span className="h-8 w-0" />
        ) : state === 'member' ? (
          <MemberMenu stack={stack} isOwner={s?.role === 'owner'} />
        ) : state === 'requested' ? (
          <SmallButton
            block={block}
            variant="secondary"
            icon={<X className="size-3.5" />}
            loading={busy}
            onClick={() =>
              void run(async () => {
                await cancelJoinRequest(stack.id);
                await done('가입 신청을 취소했어요');
              })
            }
          >
            신청 취소
          </SmallButton>
        ) : state === 'open' ? (
          <SmallButton block={block} icon={<UserPlus className="size-3.5" />} loading={busy} onClick={() => void join()}>
            가입하기
          </SmallButton>
        ) : state === 'approval' ? (
          <SmallButton block={block} icon={<UserPlus className="size-3.5" />} loading={busy} onClick={() => (stack.joinQuestions.length ? setAsking(true) : void join())}>
            가입 신청
          </SmallButton>
        ) : (
          <Tooltip
            label={state === 'invite' ? '초대 링크를 받으면 가입할 수 있어요' : state === 'banned' ? '이 Stack 에서 차단됐어요' : '지금은 가입을 받지 않아요'}
            side="bottom"
          >
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-text-subtle',
                block ? 'h-9 w-full justify-center rounded-[10px] border border-dashed border-border-strong' : 'h-8',
              )}
            >
              <Lock className="size-3.5" />
              {state === 'invite' ? '초대로만 가입' : state === 'banned' ? '가입할 수 없음' : '가입 중단'}
            </span>
          </Tooltip>
        )}
      </Swap>
      <AskDialog open={asking} questions={stack.joinQuestions} busy={busy} onClose={() => !busy && setAsking(false)} onSubmit={(a) => void join(a)} />
    </>
  );
}

function SmallButton({
  icon,
  children,
  onClick,
  loading,
  variant = 'primary',
  block = false,
}: {
  block?: boolean;
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
  loading?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Button
      variant={variant}
      className={block ? 'h-9 w-full rounded-[10px]! px-3 text-[13px]' : 'h-8 px-3 text-[13px]'}
      icon={icon}
      loading={loading}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** 가입 신청: 질문마다 답 (필수는 모두 답해야 신청) */
function AskDialog({
  open,
  questions,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  questions: JoinQuestion[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (answers: Record<string, JoinValue>) => void;
}) {
  const [values, setValues] = useState<Record<string, JoinValue>>({});
  // 열 때마다 처음부터
  useEffect(() => {
    if (open) setValues(Object.fromEntries(questions.map((q) => [q.id, emptyValue(q)])));
  }, [open, questions]);
  const missing = questions.filter((q) => q.required && !answered(q, values[q.id] ?? emptyValue(q))).length;
  return (
    <Dialog open={open} onClose={onClose} dismissable={!busy} title="가입 신청" description="운영진이 확인하면 멤버가 돼요.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!missing) onSubmit(values);
        }}
      >
        <ScrollArea outerClassName="-mx-1 max-h-[60dvh]" className="flex flex-col gap-6 px-1 pb-1">
          {questions.map((q, i) => (
            <JoinQuestionField key={q.id} q={q} index={i} value={values[q.id] ?? emptyValue(q)} onChange={(v) => setValues((s) => ({ ...s, [q.id]: v }))} />
          ))}
        </ScrollArea>
        <div className="mt-5 flex items-center justify-end gap-2">
          <Pop show={missing > 0} className="mr-auto text-[12px] text-text-subtle">
            꼭 답해야 하는 질문 {missing}개
          </Pop>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button variant="primary" type="submit" loading={busy} disabled={missing > 0}>
            신청하기
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** 멤버: ⋯ 메뉴 (나가기) */
function MemberMenu({ stack, isOwner }: { stack: StackSummary; isOwner: boolean }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (isOwner) return null;
  return (
    <>
      <Tooltip label="더 보기" side="bottom">
        <IconButton ref={ref} aria-label="더 보기" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <MoreHorizontal className="size-[17px]" />
        </IconButton>
      </Tooltip>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} placement="bottom-end" width={200} label="Stack 메뉴">
        <MenuItem
          icon={<LogOut className="size-4" />}
          danger
          onSelect={() => {
            setOpen(false);
            setConfirm(true);
          }}
        >
          이 Stack 나가기
        </MenuItem>
      </Menu>
      <Dialog
        open={confirm}
        onClose={() => !busy && setConfirm(false)}
        dismissable={!busy}
        title={`‘${stack.name}’ 에서 나갈까요?`}
        description="나가면 받은 클래스가 모두 사라져요. 다시 가입하려면 그때의 가입 방식을 따라야 해요."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
            취소
          </Button>
          <Button
            variant="danger"
            icon={<DoorOpen className="size-4" />}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await leaveStack(stack.id);
                setConfirm(false);
                refreshMembers(qc, stack.id);
                await qc.invalidateQueries({ queryKey: ['stacks'] });
                toast(`‘${stack.name}’ 에서 나왔어요`);
                navigate('/');
              } catch (e) {
                toast((e as Error).message, 'danger');
              } finally {
                setBusy(false);
              }
            }}
          >
            나가기
          </Button>
        </div>
      </Dialog>
    </>
  );
}
