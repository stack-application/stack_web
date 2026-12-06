import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAuth, useUserId } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';
import { friendly } from '../members/api';

/** 아이콘 이름 (예: 'house', 'gamepad-2') — 모든 아이콘 중에서 고름 */
export type BoardIcon = string;

export type BoardLayout = 'list' | 'gallery' | 'feed';
export type ReadAccess = 'everyone' | 'members' | 'classes' | 'managers';
/** 글 게시판 · 채팅방 (만든 뒤 못 바꿈) */
export type BoardKind = 'posts' | 'chat';
export type WriteAccess = 'members' | 'classes' | 'managers';

export interface BoardGroup {
  id: string;
  name: string;
}

/** 말머리 색: 강조 색 · 글자 색 목록과 같은 이름 */
export type PrefixColor = 'accent' | 'gray' | 'brown' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'red';
/** 말머리 (게시판마다). 아이콘은 아이콘 이름 · 이모지 · '' (없음) */
export interface Prefix {
  id: string;
  name: string;
  icon: string;
  color: PrefixColor;
}

export interface Board {
  id: string;
  kind: BoardKind;
  groupId: string | null;
  slug: string;
  name: string;
  description: string | null;
  icon: BoardIcon;
  layout: BoardLayout;
  readAccess: ReadAccess;
  writeAccess: WriteAccess;
  readClasses: string[];
  writeClasses: string[];
  prefixes: Prefix[];
  /** 글 올릴 때 말머리를 꼭 골라야 함 */
  prefixRequired: boolean;
}

export const BOARD_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/;
export const isValidBoardSlug = (s: string) => BOARD_SLUG_RE.test(s) && !s.includes('--');

export const boardsKey = (stackId: string, uid: string | null) => ['stack-boards', stackId, uid] as const;

type BoardRow = {
  id: string;
  kind: BoardKind;
  group_id: string | null;
  slug: string;
  name: string;
  description: string | null;
  icon: BoardIcon;
  layout: BoardLayout;
  read_access: ReadAccess;
  write_access: WriteAccess;
  read_classes: string[];
  write_classes: string[];
  prefixes: Prefix[] | null;
  prefix_required: boolean;
};

/** 그룹 · 게시판 받기 (읽을 수 있는 게시판만 — 서버가 거름). 순서대로 */
async function fetchBoards(stackId: string) {
  const [g, b] = await Promise.all([
    supabase.from('stack_board_groups').select('id, name').eq('stack_id', stackId).order('position').returns<BoardGroup[]>(),
    supabase
      .from('stack_boards')
      .select('id, kind, group_id, slug, name, description, icon, layout, read_access, write_access, read_classes, write_classes, prefixes, prefix_required')
      .eq('stack_id', stackId)
      .order('position')
      .returns<BoardRow[]>(),
  ]);
  if (g.error || b.error) throw new Error('게시판을 불러오지 못했어요.');
  return {
    groups: g.data,
    boards: b.data.map((r): Board => ({
      id: r.id,
      kind: r.kind ?? 'posts',
      groupId: r.group_id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      icon: r.icon,
      layout: r.layout,
      readAccess: r.read_access,
      writeAccess: r.write_access,
      readClasses: r.read_classes,
      writeClasses: r.write_classes,
      prefixes: r.prefixes ?? [],
      prefixRequired: r.prefix_required,
    })),
  };
}

/** 그룹 · 게시판 */
export function useBoards(stackId: string | undefined) {
  const uid = useUserId();
  return useQuery({ queryKey: boardsKey(stackId ?? '', uid), enabled: !!stackId, staleTime: 60_000, queryFn: () => fetchBoards(stackId!) });
}

/** Stack 에 들어가기 전에 미리 (사이드바 · 검색에서 마우스를 올리면) */
export function prefetchBoards(qc: QueryClient, stackId: string) {
  const uid = useAuth.getState().session?.user.id ?? null;
  void qc.prefetchQuery({ queryKey: boardsKey(stackId, uid), queryFn: () => fetchBoards(stackId), staleTime: 60_000 });
}

/** 게시판 · 그룹 변경을 바로 (보는 사람 모두) */
export function useBoardsRealtime(stackId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!stackId) return;
    const refresh = () => void qc.invalidateQueries({ queryKey: ['stack-boards', stackId] });
    const filter = `stack_id=eq.${stackId}`;
    const channel = supabase
      .channel(`boards:${stackId}:${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_boards', filter }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_board_groups', filter }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [stackId, qc]);
}

/** 이 게시판에 글을 쓸 수 있는지 */
export function useCanWriteBoard(boardId: string | undefined) {
  const uid = useUserId();
  return useQuery({
    queryKey: ['board-can-write', boardId, uid],
    enabled: !!boardId && !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('can_write_board', { p_board: boardId });
      if (error) return false;
      return !!data;
    },
  });
}

/** 그룹 · 게시판 한 번에 저장 (순서대로) */
export async function saveBoards(stackId: string, groups: BoardGroup[], boards: Board[]) {
  const { error } = await supabase.rpc('save_stack_boards', {
    p_stack: stackId,
    p_groups: groups.map((g) => ({ id: g.id, name: g.name.trim() })),
    p_boards: boards.map((b) => ({
      id: b.id,
      kind: b.kind,
      group_id: b.groupId,
      slug: b.slug.trim().toLowerCase(),
      name: b.name.trim(),
      description: b.description?.trim() || null,
      icon: b.icon,
      layout: b.layout,
      read_access: b.readAccess,
      write_access: b.writeAccess,
      read_classes: b.readAccess === 'classes' ? b.readClasses : [],
      write_classes: b.writeAccess === 'classes' ? b.writeClasses : [],
      prefixes: b.prefixes.map((x) => ({ id: x.id, name: x.name.trim(), icon: x.icon, color: x.color })),
      prefix_required: b.prefixRequired && b.prefixes.length > 0,
    })),
  });
  if (error) throw friendly(error);
}
