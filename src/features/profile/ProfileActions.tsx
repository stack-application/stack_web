import { useQueryClient } from '@tanstack/react-query';
import { Ban, Check, ChevronDown, Clock, Flag, MessageCircle, MoreVertical, UserCheck, UserMinus, UserPlus, X } from 'lucide-react';
import { ReportDialog } from '@/features/reports/ReportDialog';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { IconButton } from '@/components/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { AskDialog, type ConfirmAsk } from '@/components/ui/ConfirmDialog';
import { requestFriend, respondFriend, useFriends } from '@/features/friends/api';
import { askBlock, askCancelRequest, askRejectRequest, askRemoveFriend } from '@/features/friends/confirms';
import { usePeer, type Person } from '@/features/messages/api';
import { cn } from '@/lib/cn';

// 휴대폰에서는 아이콘만 (이름 옆 오른쪽에 들어가게), 넓으면 글자도
const btn = 'inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors disabled:opacity-60 sm:px-3';
const label = 'sr-only sm:not-sr-only';

/** 다른 사람 프로필의 버튼: 친구(요청 · 받기 · 친구 → 누르면 친구 삭제) · 메시지 · 더 보기(친구 삭제 · 차단 · 신고). 되돌리기 번거로운 것은 한 번 더 물음 */
export function ProfileActions({ person }: { person: Person }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const friends = useFriends().data;
  const peer = usePeer(person.handle).data;
  const state = friends?.find((f) => f.id === person.id)?.state ?? 'none';
  const blocked = !!peer?.blocked;
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const friendRef = useRef<HTMLButtonElement>(null);
  const [friendMenu, setFriendMenu] = useState(false);
  // 차단 · 친구 삭제 · 요청 취소/거절은 한 번 더 묻고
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
    <div className="flex shrink-0 items-center gap-1.5">
      <Swap id={blocked ? 'blocked' : state}>
        {blocked ? (
          <span title="차단함" className={cn(btn, 'border border-border text-text-subtle')}>
            <Ban className="size-3.5" />
            <span className={label}>차단함</span>
          </span>
        ) : state === 'friend' ? (
          // 누르면 친구 메뉴 (친구 삭제)
          <button
            ref={friendRef}
            type="button"
            aria-label="친구"
            aria-haspopup="menu"
            aria-expanded={friendMenu}
            onClick={() => setFriendMenu((v) => !v)}
            className={cn(btn, 'bg-accent-soft text-accent hover:brightness-110')}
          >
            <UserCheck className="size-3.5" />
            <span className={label}>친구</span>
            <ChevronDown className="size-3.5 opacity-70" />
          </button>
        ) : state === 'outgoing' ? (
          <button type="button" disabled={busy} onClick={() => setAsk(askCancelRequest(qc, person))} className={cn(btn, 'border border-border-strong text-text-muted hover:bg-surface-2')}>
            <Clock className="size-3.5" />
            <span className={label}>요청 보냄</span>
          </button>
        ) : state === 'incoming' ? (
          <span className="flex gap-1.5">
            <button type="button" disabled={busy} onClick={() => act(() => respondFriend(qc, person.id, true), `${person.name}님과 친구가 됐어요`)} className={cn(btn, 'bg-accent text-on-accent hover:bg-accent-hover')}>
              <Check className="size-3.5" />
              <span className={label}>친구 받기</span>
            </button>
            <button type="button" disabled={busy} onClick={() => setAsk(askRejectRequest(qc, person))} aria-label="친구 요청 거절" className={cn(btn, 'border border-border-strong px-2.5 text-text-muted hover:bg-surface-2')}>
              <X className="size-3.5" />
            </button>
          </span>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => act(async () => toast((await requestFriend(qc, person.id)) === 'friends' ? `${person.name}님과 친구가 됐어요` : '친구 요청을 보냈어요', 'success'))}
            className={cn(btn, 'bg-accent text-on-accent hover:bg-accent-hover')}
          >
            <UserPlus className="size-3.5" />
            <span className={label}>친구 추가</span>
          </button>
        )}
      </Swap>
      <button type="button" onClick={() => navigate(`/messages/${person.handle}`)} className={cn(btn, 'border border-border-strong hover:bg-surface-2')}>
        <MessageCircle className="size-3.5" />
        <span className={label}>메시지</span>
      </button>
      <IconButton ref={moreRef} aria-label="더 보기" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="size-9 text-text-muted">
        <MoreVertical className="size-4" />
      </IconButton>
      <Menu open={menu} onClose={() => setMenu(false)} anchor={moreRef} placement="bottom-end" label="프로필 메뉴" width={200}>
        {state === 'friend' && (
          <>
            <MenuItem
              icon={<UserMinus className="size-4" />}
              danger
              onSelect={() => {
                setMenu(false);
                setAsk(askRemoveFriend(qc, person));
              }}
            >
              친구 삭제
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        <MenuItem
          icon={<Ban className="size-4" />}
          danger={!blocked}
          onSelect={() => {
            setMenu(false);
            setAsk(askBlock(qc, person, blocked));
          }}
        >
          {blocked ? '차단 풀기' : '차단하기'}
        </MenuItem>
        <MenuItem
          icon={<Flag className="size-4" />}
          danger
          onSelect={() => {
            setMenu(false);
            setReporting(true);
          }}
        >
          신고하기
        </MenuItem>
      </Menu>
      <Menu open={friendMenu} onClose={() => setFriendMenu(false)} anchor={friendRef} placement="bottom-end" label="친구 메뉴" width={180}>
        <MenuItem
          icon={<UserMinus className="size-4" />}
          danger
          onSelect={() => {
            setFriendMenu(false);
            setAsk(askRemoveFriend(qc, person));
          }}
        >
          친구 삭제
        </MenuItem>
      </Menu>
      <AskDialog ask={ask} onClose={() => setAsk(null)} />
      <ReportDialog open={reporting} onClose={() => setReporting(false)} type="user" target={person.id} />
    </div>
  );
}
