import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { avatarOf } from '@/features/stacks/members/api';
import { supabase } from '@/lib/supabase';

/**
 * 친구: 요청 보내기 · 받기/거절 · 끊기. 서로 요청하면 바로 친구.
 * state: friend(친구) · incoming(받은 요청) · outgoing(보낸 요청)
 */
export type FriendState = 'friend' | 'incoming' | 'outgoing';
export interface Friend {
  id: string;
  handle: string;
  name: string;
  avatarUrl: string | null;
  state: FriendState;
  since: string;
}

export const friendsKey = ['friends'] as const;

const MESSAGES: Record<string, string> = {
  forbidden: '지금은 할 수 없어요.',
  invalid_recipient: '친구 요청을 받을 수 없는 사람이에요.',
  blocked: '친구 요청을 보낼 수 없는 사람이에요.',
  request_not_found: '이미 처리된 요청이에요.',
  rate_limited: '오늘은 친구 요청을 너무 많이 보냈어요. 내일 다시 보내 주세요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

export function useFriends() {
  const uid = useUserId();
  return useQuery({
    queryKey: [...friendsKey, uid],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async (): Promise<Friend[]> => {
      const { data, error } = await supabase.rpc('my_friends');
      if (error) throw new Error('친구를 불러오지 못했어요.');
      return (
        (data ?? []) as { user_id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null; state: FriendState; since: string }[]
      ).map((r) => ({ id: r.user_id, handle: r.handle, name: r.display_name, avatarUrl: avatarOf(r), state: r.state, since: r.since }));
    },
  });
}

/** 앱에서 한 번만: 요청 · 받기 · 끊기를 바로 */
export function useFriendsRealtime() {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel(`friends:${uid}:${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => void qc.invalidateQueries({ queryKey: friendsKey }))
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [uid, qc]);
}

const run = async (qc: ReturnType<typeof useQueryClient>, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw friendly(error);
  await qc.invalidateQueries({ queryKey: friendsKey });
  return data;
};

/** 요청 → 'requested' | 'friends' (상대가 먼저 요청했으면 바로 친구) */
export const requestFriend = (qc: ReturnType<typeof useQueryClient>, userId: string) => run(qc, 'friend_request', { p_user: userId }) as Promise<'requested' | 'friends'>;
export const respondFriend = (qc: ReturnType<typeof useQueryClient>, userId: string, accept: boolean) => run(qc, 'friend_respond', { p_user: userId, p_accept: accept });
export const removeFriend = (qc: ReturnType<typeof useQueryClient>, userId: string) => run(qc, 'friend_remove', { p_user: userId });
