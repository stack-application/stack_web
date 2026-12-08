import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useUserId } from '@/features/auth/session';
import { avatarOf } from '@/features/stacks/members/api';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

/** Stack 채팅방 메시지 (지운 것은 자리만 남음) */
export interface ChatMessage {
  id: string;
  boardId: string;
  author: { id: string; name: string; handle: string; avatarUrl: string | null };
  body: string;
  content: JSONContent | null;
  replyTo: string | null;
  createdAt: string;
  /** 고친 때 */
  editedAt: string | null;
  deleted: boolean;
}

type Row = {
  id: string;
  board_id: string;
  body: string;
  content: JSONContent | null;
  reply_to: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  author: { id: string; display_name: string; handle: string; avatar_url: string | null; avatar_path: string | null } | null;
};

const COLUMNS = 'id, board_id, body, content, reply_to, created_at, edited_at, deleted_at, author:profiles!stack_chat_messages_author_id_fkey(id, display_name, handle, avatar_url, avatar_path)';
const PAGE = 40;

const toItem = (r: Row): ChatMessage => ({
  id: r.id,
  boardId: r.board_id,
  author: r.author
    ? { id: r.author.id, name: r.author.display_name, handle: r.author.handle, avatarUrl: avatarOf(r.author) }
    : { id: '', name: '(탈퇴한 사용자)', handle: '', avatarUrl: null },
  body: r.body,
  content: r.content,
  replyTo: r.reply_to,
  createdAt: r.created_at,
  editedAt: r.edited_at,
  deleted: !!r.deleted_at,
});

export const chatKey = (boardId: string) => ['stack-chat', boardId] as const;
type Pages = InfiniteData<ChatMessage[], string | null>;

/** 최근 40개씩 (페이지 = 최근 → 예전, 위로 올리면 이어서) */
export function useChatMessages(boardId: string | undefined) {
  const uid = useUserId();
  return useInfiniteQuery({
    queryKey: chatKey(boardId ?? ''),
    enabled: !!boardId && !!uid,
    staleTime: 30_000,
    initialPageParam: null as string | null,
    getNextPageParam: (last: ChatMessage[]) => (last.length < PAGE ? undefined : last[last.length - 1]!.createdAt),
    queryFn: async ({ pageParam, signal }) => {
      let q = supabase.from('stack_chat_messages').select(COLUMNS).eq('board_id', boardId!);
      if (pageParam) q = q.lt('created_at', pageParam);
      const { data, error } = await q.order('created_at', { ascending: false }).limit(PAGE).abortSignal(signal).returns<Row[]>();
      if (error) throw new Error('채팅을 불러오지 못했어요.');
      return data.map(toItem);
    },
  });
}

/** 캐시 맨 앞(가장 최근)에 넣기 · 이미 있으면 바꾸기 */
function upsert(qc: QueryClient, m: ChatMessage) {
  qc.setQueryData<Pages>(chatKey(m.boardId), (old) => {
    if (!old) return old;
    const exists = old.pages.some((p) => p.some((x) => x.id === m.id));
    if (exists) return { ...old, pages: old.pages.map((p) => p.map((x) => (x.id === m.id ? m : x))) };
    const [first = [], ...rest] = old.pages;
    return { ...old, pages: [[m, ...first], ...rest] };
  });
}

async function fetchOne(id: string) {
  const { data } = await supabase.from('stack_chat_messages').select(COLUMNS).eq('id', id).maybeSingle<Row>();
  return data ? toItem(data) : null;
}

/** 새 메시지 · 지움을 바로 (이 방을 볼 수 있는 사람만 받음) */
export function useChatRealtime(boardId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!boardId) return;
    return live(
      `chat:${boardId}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_chat_messages', filter: `board_id=eq.${boardId}` }, (payload) => {
            const id = (payload.new as { id?: string })?.id;
            if (typeof id === 'string') void fetchOne(id).then((m) => m && upsert(qc, m));
          }),
      () => void qc.invalidateQueries({ queryKey: chatKey(boardId) }),
    );
  }, [boardId, qc]);
}

const MESSAGES: Record<string, string> = {
  forbidden: '이 채팅방에는 쓸 수 없어요.',
  not_found: '채팅방을 찾을 수 없어요.',
  invalid_message: '보낼 수 없는 내용이에요.',
  invalid_reply: '답장할 메시지가 지워졌어요.',
  rate_limited: '너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '보내지 못했어요. 잠시 후 다시 시도해 주세요.');

/** 보내기 → 바로 목록에 (실시간보다 먼저 와도 겹치지 않음) */
export async function sendChat(qc: QueryClient, boardId: string, body: string, content: JSONContent | null, replyTo: string | null) {
  const { data, error } = await supabase.rpc('send_stack_chat', { p_board: boardId, p_body: body, p_content: content, p_reply_to: replyTo });
  if (error) throw friendly(error);
  const m = await fetchOne(data as string);
  if (m) upsert(qc, m);
}

/** 지우기 (쓴 사람 · 게시판 관리 권한) */
export async function deleteChat(qc: QueryClient, m: ChatMessage) {
  const { error } = await supabase.rpc('delete_stack_chat', { p_id: m.id });
  if (error) throw new Error(error.message === 'forbidden' ? '지울 수 없는 메시지예요.' : '지우지 못했어요.');
  upsert(qc, { ...m, deleted: true, body: '', content: null });
}

/** 내 메시지 고치기 (바로 화면에, 실패하면 되돌림) */
export async function editChat(qc: QueryClient, m: ChatMessage, body: string, content: JSONContent | null) {
  upsert(qc, { ...m, body, content, editedAt: new Date().toISOString() });
  const { error } = await supabase.rpc('edit_stack_chat', { p_id: m.id, p_body: body, p_content: content });
  if (error) {
    upsert(qc, m);
    throw friendly(error);
  }
}

/** 이름 옆 배지용: 글쓴이들의 역할 · 클래스 id (그 Stack 멤버만 받음) */
export type ChatPerson = { role: 'owner' | 'admin' | 'member'; classes: string[] };
export function useChatPeople(stackId: string, userIds: string[]) {
  const ids = [...new Set(userIds.filter(Boolean))].sort();
  return useQuery({
    queryKey: ['stack-chat-people', stackId, ids.join(',')],
    enabled: ids.length > 0,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('stack_chat_people', { p_stack: stackId, p_users: ids });
      if (error) return new Map<string, ChatPerson>();
      return new Map((data as { id: string; role: ChatPerson['role']; classes: string[] }[]).map((p) => [p.id, { role: p.role, classes: p.classes }]));
    },
  });
}

/**
 * 작성 중: 비공개 방송 채널 "chat-typing:<채팅방 id>" (읽을 수 있는 사람만 듣고, 쓸 수 있는 사람만 보냄).
 * 사람마다 5초 동안 신호가 없으면 사라짐
 */
export function useChatTyping(boardId: string | undefined, me: string | null, myName: string) {
  const [typers, setTypers] = useState<{ id: string; name: string }[]>([]);
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastSent = useRef(0);
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    if (!boardId || !me) return;
    const map = timers.current;
    const drop = (id: string) => {
      window.clearTimeout(map.get(id));
      map.delete(id);
      setTypers((t) => t.filter((x) => x.id !== id));
    };
    const ch = supabase.channel(`chat-typing:${boardId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
      const p = payload as { user?: string; name?: string; typing?: boolean };
      if (!p?.user || p.user === me) return;
      if (!p.typing) return drop(p.user);
      const name = String(p.name ?? '').slice(0, 40) || '누군가';
      setTypers((t) => (t.some((x) => x.id === p.user) ? t : [...t, { id: p.user!, name }]));
      window.clearTimeout(map.get(p.user));
      map.set(p.user, window.setTimeout(() => drop(p.user!), 5000));
    }).subscribe();
    channel.current = ch;
    return () => {
      map.forEach((t) => window.clearTimeout(t));
      map.clear();
      setTypers([]);
      channel.current = null;
      lastSent.current = 0;
      void supabase.removeChannel(ch);
    };
  }, [boardId, me]);

  const notify = useCallback(
    (typing: boolean) => {
      const ch = channel.current;
      if (!ch || !me) return;
      const now = Date.now();
      if (typing && now - lastSent.current < 2500) return;
      if (!typing && lastSent.current === 0) return;
      lastSent.current = typing ? now : 0;
      void ch.send({ type: 'broadcast', event: 'typing', payload: { user: me, name: myName, typing } });
    },
    [me, myName],
  );

  return { typers, notify };
}
