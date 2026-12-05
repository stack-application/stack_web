import { Flame, House, MessageSquare, PenLine, Rows3, type LucideIcon } from 'lucide-react';
import type { Board } from '@/features/stacks/boards/api';

/** 게시판 목록 맨 위 기본 항목 (내 것은 로그인했을 때만) */
export interface Special {
  id: 'home' | 'all' | 'popular' | 'mine' | 'commented';
  label: string;
  desc: string;
  icon: LucideIcon;
  needsLogin: boolean;
}
/** 홈: 운영진이 꾸미는 첫 화면 (있거나 꾸밀 수 있는 사람에게만) */
export const HOME: Special = { id: 'home', label: '홈', desc: '', icon: House, needsLogin: false };
export const SPECIALS: Special[] = [
  { id: 'all', label: '전체 글', desc: '모든 게시판의 글', icon: Rows3, needsLogin: false },
  { id: 'popular', label: '인기 글', desc: '좋아요를 많이 받은 글', icon: Flame, needsLogin: false },
  { id: 'mine', label: '내가 쓴 글', desc: '이 Stack 에 내가 쓴 글', icon: PenLine, needsLogin: true },
  { id: 'commented', label: '댓글 단 글', desc: '내가 댓글을 단 글', icon: MessageSquare, needsLogin: true },
];
export const specialOf = (id: string | null | undefined) => (id === 'home' ? HOME : SPECIALS.find((s) => s.id === id));

/** 게시판 목록 위젯 설정 (DB private.widget_spec('boards') 와 같은 키) */
export interface BoardsConfig {
  /** 위쪽 제목 (비우면 없음) */
  title: string;
  /** 세로 목록 / 가로 탭 (위 · 아래에 길게 놓을 때) */
  orientation: 'vertical' | 'horizontal';
  /** 모든 게시판 / 고른 게시판만 */
  boardMode: 'all' | 'pick';
  boards: string[];
  showGroups: boolean;
  showIcons: boolean;
  /** 맨 위 기본 항목 (전체 글 · 인기 글 · 내가 쓴 글 · 댓글 단 글) */
  showAll: boolean;
  allLabel: string;
  size: 'sm' | 'md' | 'lg';
  /** 고른 항목 표시: 옅은 바탕 / 강조 색 / 왼쪽(아래) 막대 */
  highlight: 'soft' | 'accent' | 'bar';
  /** 그룹 사이 구분선 */
  dividers: boolean;
  surface: 'card' | 'plain';
  radius: number;
}

export const BOARDS_DEFAULTS: BoardsConfig = {
  title: '게시판',
  orientation: 'vertical',
  boardMode: 'all',
  boards: [],
  showGroups: true,
  showIcons: true,
  showAll: true,
  allLabel: '전체 글',
  size: 'md',
  highlight: 'soft',
  dividers: true,
  surface: 'card',
  radius: 16,
};

export const readBoardsConfig = (raw: Record<string, unknown>): BoardsConfig => ({ ...BOARDS_DEFAULTS, ...(raw as Partial<BoardsConfig>) });

/** 이 위젯에 보이는 게시판 (고른 것만 · 순서는 게시판 설정 순서) */
export const visibleBoards = (c: BoardsConfig, boards: Board[]) => (c.boardMode === 'pick' ? boards.filter((b) => c.boards.includes(b.id)) : boards);

/** 보이는 기본 항목 (홈은 맨 위, 있을 때만) */
export const visibleSpecials = (c: BoardsConfig, signedIn: boolean, showHome = false) => [
  ...(showHome ? [HOME] : []),
  ...(c.showAll ? SPECIALS.filter((s) => signedIn || !s.needsLogin) : []),
];

/** 처음 고른 항목: 전체 글이 있으면 전체, 없으면 첫 게시판 */
export const firstPick = (c: BoardsConfig, boards: Board[]) => (c.showAll ? 'all' : (visibleBoards(c, boards)[0]?.id ?? 'all'));
