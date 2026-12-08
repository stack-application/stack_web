import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { avatarOf } from '@/features/stacks/members/api';
import { stackLogoUrl } from '@/features/stacks/queries';
import type { StackIcon } from '@/features/stacks/types';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { useInAppNotices } from './inapp';

export type NotificationKind = 'comment' | 'reply' | 'mention' | 'tagged' | 'join_request' | 'join_approved' | 'welcome' | 'promoted' | 'report' | 'post_like' | 'notice' | 'friend_request' | 'friend_accepted' | 'message';

/** 알림 화면의 거르기 */
export type NotificationFilter = 'all' | 'unread' | 'comment' | 'like' | 'join' | 'notice' | 'friend' | 'report';
const FILTER_KINDS: Partial<Record<NotificationFilter, NotificationKind[]>> = {
  comment: ['comment', 'reply', 'mention', 'tagged'],
  like: ['post_like'],
  join: ['join_request', 'join_approved', 'welcome', 'promoted'],
  notice: ['notice'],
  friend: ['friend_request', 'friend_accepted'],
  report: ['report'],
};

export interface Notification {
  id: string;
  kind: NotificationKind;
  excerpt: string;
  /** 합친 알림의 나머지 사람 수 (좋아요: "○○님 외 N명") */
  extra: number;
  createdAt: string;
  read: boolean;
  postId: string | null;
  commentId: string | null;
  /** 글을 더는 읽을 수 없으면 null */
  postTitle: string | null;
  actor: { id: string; name: string; handle: string; avatarUrl: string | null } | null;
  stack: { slug: string; name: string; icon: StackIcon } | null;
}

type Row = {
  id: string;
  kind: NotificationKind;
  excerpt: string;
  extra: number;
  created_at: string;
  read_at: string | null;
  post_id: string | null;
  comment_id: string | null;
  actor: { id: string; display_name: string; handle: string; avatar_url: string | null; avatar_path: string | null } | null;
  stack: { slug: string; name: string; logo_path: string | null; logo_color: string } | null;
  post: { title: string } | null;
};

const COLUMNS =
  'id, kind, excerpt, extra, created_at, read_at, post_id, comment_id, actor:profiles!actor_id(id, display_name, handle, avatar_url, avatar_path), stack:stacks!stack_id(slug, name, logo_path, logo_color), post:stack_posts!post_id(title)';
const PAGE = 30;

const toItem = (r: Row): Notification => ({
  id: r.id,
  kind: r.kind,
  excerpt: r.excerpt,
  extra: r.extra ?? 0,
  createdAt: r.created_at,
  read: !!r.read_at,
  postId: r.post_id,
  commentId: r.comment_id,
  postTitle: r.post?.title ?? null,
  actor: r.actor ? { id: r.actor.id, name: r.actor.display_name, handle: r.actor.handle, avatarUrl: avatarOf(r.actor) } : null,
  stack: r.stack
    ? { slug: r.stack.slug, name: r.stack.name, icon: { url: r.stack.logo_path ? stackLogoUrl(r.stack.logo_path) : undefined, color: r.stack.logo_color } }
    : null,
});

export const notificationsKey = ['notifications'] as const;

/** 알림 문구 (기기 알림과 같은 말) */
export function notificationText(n: Pick<Notification, 'kind' | 'actor' | 'extra' | 'excerpt'> & { commentId?: string | null; stack?: Notification['stack'] }) {
  const who = n.actor?.name ?? '누군가';
  switch (n.kind) {
    case 'comment':
      return `${who}님이 내 글에 댓글을 남겼어요`;
    case 'reply':
      return `${who}님이 내 댓글에 답글을 남겼어요`;
    case 'mention':
      return `${who}님이 나에게 답글을 남겼어요`;
    case 'tagged':
      return n.commentId ? `${who}님이 댓글에서 나를 불렀어요` : `${who}님이 글에서 나를 불렀어요`;
    case 'join_request':
      return `${who}님이 가입을 신청했어요`;
    case 'join_approved':
      return '가입이 승인됐어요';
    case 'welcome':
      return `환영해요! ${n.stack?.name ?? 'Stack'} 의 새 멤버가 됐어요`;
    case 'promoted':
      return `등업했어요! 이제 '${n.excerpt}' 클래스예요`;
    case 'report':
      return '새 신고가 들어왔어요';
    case 'post_like':
      return n.extra > 0 ? `${who}님 외 ${n.extra}명이 내 글을 좋아해요` : `${who}님이 내 글을 좋아해요`;
    case 'notice':
      return '새 공지가 올라왔어요';
    case 'friend_request':
      return `${who}님이 친구 요청을 보냈어요`;
    case 'friend_accepted':
      return `${who}님과 친구가 됐어요`;
    case 'message':
      return `${who}님의 메시지`;
  }
}

/** 누르면 갈 곳 (신고 알림: 사이트 운영자는 운영 화면, Stack 운영진은 Stack 설정의 신고) */
export function notificationHref(n: Notification, siteAdmin = false) {
  if (n.kind === 'friend_request') return '/friends';
  if (n.kind === 'message') return n.actor ? `/messages/${n.actor.handle}` : '/messages';
  if (n.kind === 'friend_accepted') return n.actor ? `/u/${n.actor.handle}` : '/friends';
  if (n.kind === 'report') return siteAdmin ? '/admin' : n.stack ? `/s/${n.stack.slug}/settings/reports` : null;
  if (!n.stack) return null;
  if (n.kind === 'join_request') return `/s/${n.stack.slug}/settings/members`;
  if (n.kind === 'join_approved') return `/s/${n.stack.slug}`;
  return n.postId ? `/s/${n.stack.slug}/p/${n.postId}` : `/s/${n.stack.slug}`;
}

export function useNotifications(filter: NotificationFilter = 'all') {
  const uid = useUserId();
  return useInfiniteQuery({
    queryKey: [...notificationsKey, 'list', uid, filter],
    enabled: !!uid,
    staleTime: 15_000,
    initialPageParam: 0,
    getNextPageParam: (last: Notification[], pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam, signal }) => {
      // 메시지 알림은 기기 알림용 (목록에는 메시지 화면이 따로 있어서 뺌)
      let q = supabase.from('notifications').select(COLUMNS).neq('kind', 'message');
      if (filter === 'unread') q = q.is('read_at', null);
      const kinds = FILTER_KINDS[filter];
      if (kinds) q = q.in('kind', kinds);
      const { data, error } = await q
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
        .abortSignal(signal)
        .returns<Row[]>();
      if (error) throw new Error('알림을 불러오지 못했어요.');
      return data.map(toItem);
    },
  });
}

/** 안 읽은 알림 수 (사이드바 · 바텀 내비 배지) */
export function useUnreadCount() {
  const uid = useUserId();
  return useQuery({
    queryKey: [...notificationsKey, 'unread', uid],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null).neq('kind', 'message');
      if (error) throw new Error('알림을 불러오지 못했어요.');
      return count ?? 0;
    },
    select: (n) => (uid ? n : 0),
  });
}

/** 지금 주소 (앱 기준 경로) */
const here = () => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const p = window.location.pathname;
  return base && p.startsWith(base) ? p.slice(base.length) || '/' : p;
};

/**
 * 새 알림을 화면 위에 띄울지: 화면이 보일 때만, 그리고 이미 그걸 보고 있지 않을 때만
 * (알림 화면 · 그 글 · 메시지 화면에 있으면 안 띄움)
 */
async function announce(id: string) {
  if (document.visibilityState !== 'visible') return;
  const { data } = await supabase.from('notifications').select(COLUMNS).eq('id', id).maybeSingle<Row>();
  if (!data || data.read_at) return;
  const n = toItem(data);
  const path = here();
  if (path === '/notifications') return;
  if (n.kind === 'message' && path.startsWith('/messages')) return;
  if (n.postId && n.stack && path === `/s/${n.stack.slug}/p/${n.postId}`) return;
  useInAppNotices.getState().push(n);
}

/** 앱에서 한 번만: 새 알림 · 읽음 · 지움을 바로 */
export function useNotificationsRealtime() {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    return live(
      `notifications:${uid}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, (payload) => {
            // 새 알림: 화면 위에 잠깐 띄움
            if (payload.eventType === 'INSERT' && typeof (payload.new as { id?: unknown }).id === 'string') void announce((payload.new as { id: string }).id);
            void qc.invalidateQueries({ queryKey: notificationsKey });
            // 사이드바의 '나를 부른 수' 배지
            void qc.invalidateQueries({ queryKey: ['stacks', 'badges', uid] });
          }),
      () => {
        void qc.invalidateQueries({ queryKey: notificationsKey });
        void qc.invalidateQueries({ queryKey: ['stacks', 'badges', uid] });
      },
    );
  }, [uid, qc]);
}

const MESSAGES: Record<string, string> = {
  forbidden: '지금은 알림을 바꿀 수 없어요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

/** 읽음 (ids 가 없으면 전부). 화면은 먼저 바꾸고 서버에 */
/** 글을 열면 그 글의 내 알림(신고 빼고)을 읽음으로 */
export async function markPostNotificationsRead(qc: ReturnType<typeof useQueryClient>, uid: string, postId: string) {
  const { data, error } = await supabase.rpc('mark_post_notifications_read', { p_post: postId });
  if (!error && (data as number) > 0) {
    void qc.invalidateQueries({ queryKey: notificationsKey });
    void qc.invalidateQueries({ queryKey: ['stacks', 'badges', uid] });
  }
}

export async function markRead(qc: ReturnType<typeof useQueryClient>, uid: string, ids?: string[]) {
  const listKey = [...notificationsKey, 'list', uid];
  const unreadKey = [...notificationsKey, 'unread', uid];
  const prevLists = qc.getQueriesData<InfiniteData<Notification[]>>({ queryKey: listKey });
  const prevUnread = qc.getQueryData<number>(unreadKey);
  const hit = (n: Notification) => !n.read && (!ids || ids.includes(n.id));
  const seen = new Set<string>();
  for (const [, d] of prevLists) d?.pages.flat().forEach((n) => hit(n) && seen.add(n.id));
  qc.setQueriesData<InfiniteData<Notification[]>>({ queryKey: listKey }, (d) => d && { ...d, pages: d.pages.map((p) => p.map((n) => (hit(n) ? { ...n, read: true } : n))) });
  qc.setQueryData<number>(unreadKey, (c) => (ids ? Math.max((c ?? 0) - seen.size, 0) : 0));
  const { error } = await supabase.rpc('mark_notifications_read', { p_ids: ids ?? null });
  if (error) {
    for (const [key, d] of prevLists) qc.setQueryData(key, d);
    qc.setQueryData(unreadKey, prevUnread);
    throw friendly(error);
  }
}

/** 알림 하나 지우기 (화면에서 먼저 빼고 서버에) */
export async function deleteNotification(qc: ReturnType<typeof useQueryClient>, uid: string, n: Notification) {
  const listKey = [...notificationsKey, 'list', uid];
  const unreadKey = [...notificationsKey, 'unread', uid];
  const prevLists = qc.getQueriesData<InfiniteData<Notification[]>>({ queryKey: listKey });
  const prevUnread = qc.getQueryData<number>(unreadKey);
  qc.setQueriesData<InfiniteData<Notification[]>>({ queryKey: listKey }, (d) => d && { ...d, pages: d.pages.map((p) => p.filter((x) => x.id !== n.id)) });
  if (!n.read) qc.setQueryData<number>(unreadKey, (c) => Math.max((c ?? 0) - 1, 0));
  const { error } = await supabase.rpc('delete_notifications', { p_ids: [n.id] });
  if (error) {
    for (const [key, d] of prevLists) qc.setQueryData(key, d);
    qc.setQueryData(unreadKey, prevUnread);
    throw friendly(error);
  }
}

export async function clearNotifications(qc: ReturnType<typeof useQueryClient>) {
  const { error } = await supabase.rpc('clear_notifications');
  if (error) throw friendly(error);
  await qc.invalidateQueries({ queryKey: notificationsKey });
}
