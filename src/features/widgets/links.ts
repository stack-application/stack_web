import { createContext, useContext } from 'react';
import { create } from 'zustand';
import type { WidgetRow, WidgetType } from './types';

/**
 * Stack 첫 화면 부품끼리 주고받기.
 * - 보내는 쪽: 게시판 목록 → 고른 게시판, 검색창 → 검색어
 * - 받는 쪽: 설정에 보내는 부품 id (글 목록 inBoard · inQuery, 글쓰기 버튼 inBoard)
 * 부품 배치 · 연결은 src/features/stacks/home/parts.ts 에서 정해 둠.
 */
export type Signal = 'board' | 'query';

/** 이 부품이 내보내는 것 */
const OUTPUT: Partial<Record<WidgetType, Signal>> = { boards: 'board', search: 'query' };

/** 지금 화면의 부품 목록 */
export const WidgetListContext = createContext<WidgetRow[]>([]);
export const useWidgetList = () => useContext(WidgetListContext);

/** 부품이 보낸 값 (게시판: 고른 게시판 id · 'all' / 검색어). 페이지에 머무는 동안만 */
export const useSignals = create<{
  board: Record<string, string>;
  query: Record<string, string>;
  /** 고르거나 검색할 때마다 1씩 (같은 게시판을 다시 눌러도) — 글 화면에서 목록으로 돌아가는 데 씀 */
  seq: number;
  setBoard: (widgetId: string, value: string) => void;
  /** 기본값 맞추기처럼 사용자가 고른 게 아닐 때 (글 화면에서 목록으로 옮기지 않음) */
  setBoardQuiet: (widgetId: string, value: string) => void;
  setQuery: (widgetId: string, value: string) => void;
}>()((set) => ({
  board: {},
  query: {},
  seq: 0,
  setBoard: (widgetId, value) => set((s) => ({ board: { ...s.board, [widgetId]: value }, seq: s.seq + 1 })),
  setBoardQuiet: (widgetId, value) => set((s) => ({ board: { ...s.board, [widgetId]: value } })),
  setQuery: (widgetId, value) => set((s) => ({ query: { ...s.query, [widgetId]: value }, seq: s.seq + 1 })),
}));

/** 이어진 보내는 부품 (설정 키로) */
export function useLinkedSource(widget: WidgetRow, key: string, signal: Signal) {
  const widgets = useWidgetList();
  const id = widget.config[key];
  return typeof id === 'string' ? widgets.find((w) => w.id === id && OUTPUT[w.type] === signal) : undefined;
}
