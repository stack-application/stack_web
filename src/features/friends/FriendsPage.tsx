import { useQueryClient } from '@tanstack/react-query';
import { Check, Clock, LogIn, MessageCircle, MoreVertical, UserMinus, UserRound, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { IconButton } from '@/components/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useAuth, useUserId } from '@/features/auth/session';
import { profileHref } from '@/features/profile/publicProfile';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { respondFriend, useFriends, type Friend, type FriendState } from './api';
import { AskDialog, type ConfirmAsk } from '@/components/ui/ConfirmDialog';
import { askCancelRequest, askRejectRequest, askRemoveFriend } from './confirms';
import { usePageTitle } from '@/hooks/usePageTitle';

type Tab = FriendState;
const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'friend', label: '친구', empty: '아직 친구가 없어요. 프로필에서 친구 추가를 눌러 보세요.' },
  { id: 'incoming', label: '받은 요청', empty: '받은 친구 요청이 없어요.' },
  { id: 'outgoing', label: '보낸 요청', empty: '보낸 친구 요청이 없어요.' },
];

/** 친구 (/friends): 친구 · 받은 요청 · 보낸 요청 */
export function FriendsPage() {
  usePageTitle('친구');
  const uid = useUserId();
  const ready = useAuth((s) => s.ready);
  const all = useFriends();
  const items = all.data ?? [];
  const incoming = items.filter((f) => f.state === 'incoming').length;
  const [tab, setTab] = useState<Tab>(() => 'friend');
  const list = items.filter((f) => f.state === tab);
  const id = useId();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <h1 className="text-2xl font-semibold tracking-tight">친구</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">친구와 메시지를 주고받고, 받은 요청을 확인해요.</p>

      {ready && !uid ? (
        <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-16 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
            <LogIn className="size-4" />
          </span>
          <p className="mt-3 text-[14px] font-medium">로그인하고 친구를 만들어 보세요</p>
          <Link to="/login" className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent hover:bg-accent-hover">
            로그인
          </Link>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="친구 거르기" className="mt-5 flex gap-1.5">
            {TABS.map((t) => {
              const on = t.id === tab;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'relative inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors',
                    on ? 'border-transparent text-text' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
                  )}
                >
                  {on && <motion.span layoutId={`${id}-tab`} transition={spring.snappy} className="absolute inset-0 z-0 rounded-full border border-border-strong bg-surface-2" />}
                  <span className="relative z-[1]">{t.label}</span>
                  {t.id === 'incoming' && incoming > 0 && (
                    <span className="relative z-[1] rounded-full bg-accent px-1.5 text-[11px] leading-[18px] font-semibold text-on-accent tabular-nums">{incoming}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 비어 있으면 남은 높이 가운데에 안내 */}
          <Swap id={`${tab}:${all.isPending}`} className="mt-4 flex flex-1 flex-col" fill>
            {all.isPending ? (
              <div className="flex flex-col gap-1" aria-busy>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-xl bg-surface" />
                ))}
              </div>
            ) : list.length === 0 ? (
              <div className="grid flex-1 place-items-center pb-16 text-center">
                <div className="flex flex-col items-center">
                  <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-subtle">
                    <Users className="size-4" />
                  </span>
                  <p className="mt-3 text-[13px] text-text-subtle">{TABS.find((t) => t.id === tab)!.empty}</p>
                </div>
              </div>
            ) : (
              <ul className="-mx-3 flex flex-col">
                <AnimatePresence initial={false}>
                  {list.map((f) => (
                    <motion.li key={f.id} layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
                      <FriendRow f={f} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </Swap>
        </>
      )}
    </div>
  );
}

function FriendRow({ f }: { f: Friend }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done, 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2/50">
      <Link to={profileHref(f.handle)} className="flex min-w-0 flex-1 items-center gap-3">
        <UserAvatar userId={f.id} name={f.name} url={f.avatarUrl} className="size-10 shrink-0 text-[15px]" />
        <span className="min-w-0">
          <NameTag userId={f.id} name={f.name} className="flex text-[14.5px] font-medium" />
          <span className="block truncate text-[12.5px] text-text-subtle">@{f.handle}</span>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-1">
        {f.state === 'friend' ? (
          <>
            <Action label="메시지" onClick={() => navigate(`/messages/${f.handle}`)}>
              <MessageCircle className="size-4" />
            </Action>
            <FriendMenu f={f} />
          </>
        ) : f.state === 'incoming' ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => respondFriend(qc, f.id, true), `${f.name}님과 친구가 됐어요`)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-[13px] font-medium text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              <Check className="size-3.5" />
              받기
            </button>
            <Action label="거절" disabled={busy} onClick={() => setAsk(askRejectRequest(qc, f))}>
              <X className="size-4" />
            </Action>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setAsk(askCancelRequest(qc, f))}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong px-3 text-[13px] font-medium text-text-muted transition-colors hover:bg-surface-2 disabled:opacity-60"
          >
            <Clock className="size-3.5" />
            요청 취소
          </button>
        )}
      </div>
      <AskDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

/** 친구 줄의 더 보기: 프로필 보기 · 친구 삭제 (확인 후) */
function FriendMenu({ f }: { f: Friend }) {
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  return (
    <>
      <IconButton ref={ref} aria-label="더 보기" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="size-8 text-text-muted">
        <MoreVertical className="size-4" />
      </IconButton>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} placement="bottom-end" label={`${f.name} 메뉴`} width={180}>
        <MenuItem
          icon={<UserRound className="size-4" />}
          onSelect={() => {
            setOpen(false);
            navigate(profileHref(f.handle));
          }}
        >
          프로필 보기
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={<UserMinus className="size-4" />}
          danger
          onSelect={() => {
            setOpen(false);
            setAsk(askRemoveFriend(qc, f));
          }}
        >
          친구 삭제
        </MenuItem>
      </Menu>
      <AskDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function Action({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Tooltip label={label} side="top">
      <IconButton aria-label={label} disabled={disabled} onClick={onClick} className="size-8 text-text-muted">
        {children}
      </IconButton>
    </Tooltip>
  );
}
