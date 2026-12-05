import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { avatarOf } from '@/features/stacks/members/api';
import { supabase } from '@/lib/supabase';

/**
 * 메시지 (사람끼리 1:1 대화)
 * - 대화 목록 · 안 읽은 수는 함수로 (상대 정보 · 안 읽은 수를 함께)
 * - 대화 안의 메시지는 최근 것부터 40개씩, 위로 올리면 이어서
 * - 보내기 · 읽음 · 지우기 · 차단은 함수로만
 */
export interface Person {
  id: string;
  handle: string;
  name: string;
  avatarUrl: string | null;
}
export interface ConversationItem {
  id: string;
  other: Person;
  lastMessage: string;
  lastMessageAt: string;
  lastFromMe: boolean;
  unread: number;
  blocked: boolean;
}
export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  /** 글자 요약 (목록 · 기기 알림 · 찾기용) */
  body: string;
  /** 블록 내용 (서식 · 목록 · 인용 · 코드 · 사진 · 링크). 예전 메시지 · 글자만 보낸 것은 null */
  content: JSONContent | null;
  createdAt: string;
  /** 보내는 중 (화면에 먼저 띄운 것) */
  pending?: boolean;
}

export const messagesKey = ['messages'] as const;
const PAGE = 40;

const MESSAGES: Record<string, string> = {
  forbidden: '지금은 메시지를 보낼 수 없어요.',
  invalid_recipient: '메시지를 받을 수 없는 사람이에요.',
  invalid_message: '메시지는 1~2000자로 써 주세요.',
  blocked: '상대가 메시지를 받지 않아요.',
  you_blocked: '차단한 사람이에요. 차단을 풀면 보낼 수 있어요.',
  rate_limited: '너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

type ConvRow = {
  id: string;
  other_id: string;
  other_handle: string;
  other_name: string;
  other_avatar_url: string | null;
  other_avatar_path: string | null;
  last_message: string;
  last_message_at: string;
  last_from_me: boolean;
  unread: number;
  blocked: boolean;
};

export function useConversations() {
  const uid = useUserId();
  return useQuery({
    queryKey: [...messagesKey, 'list', uid],
    enabled: !!uid,
    staleTime: 15_000,
    queryFn: async (): Promise<ConversationItem[]> => {
      const { data, error } = await supabase.rpc('my_conversations', { p_limit: 100 });
      if (error) throw new Error('대화를 불러오지 못했어요.');
      return ((data ?? []) as ConvRow[]).map((r) => ({
        id: r.id,
        other: { id: r.other_id, handle: r.other_handle, name: r.other_name, avatarUrl: avatarOf({ avatar_url: r.other_avatar_url, avatar_path: r.other_avatar_path }) },
        lastMessage: r.last_message,
        lastMessageAt: r.last_message_at,
        lastFromMe: r.last_from_me,
        unread: r.unread,
        blocked: r.blocked,
      }));
    },
  });
}

/** 안 읽은 메시지 수 (사이드바 · 머리 배지) */
export function useUnreadMessages() {
  const uid = useUserId();
  return useQuery({
    queryKey: [...messagesKey, 'unread', uid],
    enabled: !!uid,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_unread_messages');
      if (error) throw new Error('메시지를 불러오지 못했어요.');
      return (data as number) ?? 0;
    },
    select: (n) => (uid ? n : 0),
  });
}

/** 상대 (아이디로) + 그 사람과의 대화 id (아직 없으면 null) + 내가 차단했는지 */
export function usePeer(handle: string | undefined) {
  const uid = useUserId();
  return useQuery({
    queryKey: [...messagesKey, 'peer', uid, handle],
    enabled: !!uid && !!handle,
    staleTime: 30_000,
    queryFn: async () => {
      const { data: p, error } = await supabase
        .from('profiles')
        .select('id, handle, display_name, avatar_url, avatar_path')
        .eq('handle', handle!.toLowerCase())
        .maybeSingle<{ id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null }>();
      if (error) throw new Error('상대를 불러오지 못했어요.');
      if (!p) return null;
      const [a, b] = uid! < p.id ? [uid!, p.id] : [p.id, uid!];
      const [{ data: c }, { data: blk }] = await Promise.all([
        supabase.from('conversations').select('id').eq('user_a', a).eq('user_b', b).maybeSingle<{ id: string }>(),
        supabase.from('user_blocks').select('blocked').eq('blocked', p.id).maybeSingle(),
      ]);
      const person: Person = { id: p.id, handle: p.handle, name: p.display_name, avatarUrl: avatarOf(p) };
      return { person, conversationId: c?.id ?? null, blocked: !!blk };
    },
  });
}

type MsgRow = { id: string; conversation_id: string; sender_id: string; body: string; content: JSONContent | null; created_at: string };
const toMsg = (r: MsgRow): Message => ({ id: r.id, conversationId: r.conversation_id, senderId: r.sender_id, body: r.body, content: r.content ?? null, createdAt: r.created_at });
export type MessagesData = InfiniteData<Message[], string | null>;

/** 대화의 메시지: 최근 것부터 40개씩 (화면에는 오래된 것 → 최근 순으로 뒤집어 보여 줌) */
export function useMessages(conversationId: string | null | undefined) {
  return useInfiniteQuery({
    queryKey: [...messagesKey, 'thread', conversationId],
    enabled: !!conversationId,
    staleTime: Infinity,
    initialPageParam: null as string | null,
    getNextPageParam: (last: Message[]) => (last.length < PAGE ? undefined : last[last.length - 1]!.createdAt),
    queryFn: async ({ pageParam, signal }) => {
      let q = supabase.from('messages').select('id, conversation_id, sender_id, body, content, created_at').eq('conversation_id', conversationId!);
      if (pageParam) q = q.lt('created_at', pageParam);
      const { data, error } = await q.order('created_at', { ascending: false }).limit(PAGE).abortSignal(signal).returns<MsgRow[]>();
      if (error) throw new Error('메시지를 불러오지 못했어요.');
      return data.map(toMsg);
    },
  });
}

/** 새 메시지를 바로: 이 대화에 들어오면 목록 맨 앞(최근)에 끼움 · 목록/배지는 새로 */
export function useMessagesRealtime() {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel(`messages:${uid}:${crypto.randomUUID().slice(0, 8)}`)
      // 정책상 내 대화의 메시지만 옴
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => {
        const m = toMsg(p.new as MsgRow);
        qc.setQueryData<MessagesData>([...messagesKey, 'thread', m.conversationId], (d) => {
          if (!d) return d;
          const first = d.pages[0] ?? [];
          if (first.some((x) => x.id === m.id)) return d;
          // 내가 보내 먼저 띄운 것은 진짜로 바꿈
          const rest = first.filter((x) => !(x.pending && x.senderId === m.senderId && x.body === m.body));
          return { ...d, pages: [[m, ...rest], ...d.pages.slice(1)] };
        });
        void qc.invalidateQueries({ queryKey: [...messagesKey, 'list'] });
        void qc.invalidateQueries({ queryKey: [...messagesKey, 'unread'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => {
        void qc.invalidateQueries({ queryKey: [...messagesKey, 'list'] });
        void qc.invalidateQueries({ queryKey: [...messagesKey, 'unread'] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [uid, qc]);
}

/** 보내기: 화면에 먼저 띄우고 서버에 → 대화 id */
export async function sendMessage(qc: ReturnType<typeof useQueryClient>, me: string, to: Person, conversationId: string | null, body: string, content: JSONContent | null = null) {
  const temp: Message = { id: `temp-${crypto.randomUUID()}`, conversationId: conversationId ?? '', senderId: me, body, content, createdAt: new Date().toISOString(), pending: true };
  const key = [...messagesKey, 'thread', conversationId];
  if (conversationId) qc.setQueryData<MessagesData>(key, (d) => (d ? { ...d, pages: [[temp, ...(d.pages[0] ?? [])], ...d.pages.slice(1)] } : d));
  const { data, error } = await supabase.rpc('send_message', { p_to: to.id, p_body: body, p_content: content });
  if (error) {
    if (conversationId) qc.setQueryData<MessagesData>(key, (d) => (d ? { ...d, pages: d.pages.map((p) => p.filter((x) => x.id !== temp.id)) } : d));
    throw friendly(error);
  }
  void qc.invalidateQueries({ queryKey: [...messagesKey, 'list'] });
  return data as string;
}

export async function markConversationRead(qc: ReturnType<typeof useQueryClient>, conversationId: string) {
  const { error } = await supabase.rpc('mark_conversation_read', { p_conv: conversationId });
  if (!error) {
    void qc.invalidateQueries({ queryKey: [...messagesKey, 'unread'] });
    void qc.invalidateQueries({ queryKey: [...messagesKey, 'list'] });
  }
}

export async function clearConversation(qc: ReturnType<typeof useQueryClient>, conversationId: string) {
  const { error } = await supabase.rpc('clear_conversation', { p_conv: conversationId });
  if (error) throw friendly(error);
  qc.removeQueries({ queryKey: [...messagesKey, 'thread', conversationId] });
  await qc.invalidateQueries({ queryKey: messagesKey });
}

export async function setBlocked(qc: ReturnType<typeof useQueryClient>, userId: string, block: boolean) {
  const { error } = await supabase.rpc(block ? 'block_user' : 'unblock_user', { p_user: userId });
  if (error) throw friendly(error);
  await qc.invalidateQueries({ queryKey: messagesKey });
  await qc.invalidateQueries({ queryKey: ['friends'] });
}
