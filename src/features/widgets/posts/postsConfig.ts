import type { Prefix } from '@/features/stacks/boards/api';
/** 글 목록 위젯 설정 (DB private.widget_spec('posts') 와 같은 키) */
export interface PostsConfig {
  /** 연결된 게시판 목록 위젯이 고른 것 / 게시판 하나 / 모든 게시판 */
  source: 'link' | 'board' | 'all';
  /** 연결: 보내는 게시판 목록 위젯 id */
  inBoard: string | null;
  /** 연결: 검색어를 보내는 검색창 위젯 id */
  inQuery: string | null;
  boardId: string | null;
  /** 위쪽: 게시판 이름 · 설명 · 글쓰기 */
  showHeader: boolean;
  showDesc: boolean;
  showWrite: boolean;
  /** 표 / 목록 / 카드 */
  view: 'table' | 'list' | 'cards';
  colPrefix: boolean;
  colNumber: boolean;
  colAuthor: boolean;
  colDate: boolean;
  colViews: boolean;
  colLikes: boolean;
  colComments: boolean;
  perPage: number;
  /** 공지 글을 맨 위에 */
  showNotices: boolean;
  /** 3분 전 / 2026.12.05. */
  dateFormat: 'relative' | 'date';
  density: 'compact' | 'normal' | 'relaxed';
  /** 페이지 번호 / 더 보기 / 없음 */
  /** 페이지 번호 / 더 보기 / 내려가면 이어서(무한 스크롤) / 없음 */
  paging: 'pages' | 'more' | 'infinite' | 'none';
  /** 줄마다 번갈아 옅은 바탕 */
  stripes: boolean;
  surface: 'card' | 'plain';
  radius: number;
}

export const POSTS_DEFAULTS: PostsConfig = {
  source: 'all',
  inBoard: null,
  inQuery: null,
  boardId: null,
  showHeader: true,
  showDesc: true,
  showWrite: true,
  view: 'table',
  colPrefix: true,
  colNumber: false,
  colAuthor: true,
  colDate: true,
  colViews: true,
  colLikes: true,
  colComments: true,
  perPage: 15,
  showNotices: true,
  dateFormat: 'date',
  density: 'normal',
  paging: 'pages',
  stripes: false,
  surface: 'card',
  radius: 16,
};

export const readPostsConfig = (raw: Record<string, unknown>): PostsConfig => ({ ...POSTS_DEFAULTS, ...(raw as Partial<PostsConfig>) });

/** 글 한 줄 (글 기능이 생기면 서버에서) */
export interface PostItem {
  id: string;
  number: number;
  /** 말머리 (게시판의 말머리 목록에서 찾은 것) */
  prefix: Prefix | null;
  title: string;
  /** 글 앞부분 (피드 보기) */
  excerpt: string;
  /** 대표 사진 (갤러리 · 피드 보기) */
  thumbUrl: string | null;
  author: string;
  /** 글쓴이 id (꾸미기 · 배지) */
  authorId?: string | null;
  authorAvatar: string | null;
  createdAt: string;
  views: number;
  likes: number;
  comments: number;
  notice: boolean;
  hasImage: boolean;
}

const two = (n: number) => String(n).padStart(2, '0');
export function formatPostDate(iso: string, format: PostsConfig['dateFormat']) {
  const d = new Date(iso);
  if (format === 'relative') {
    const min = Math.floor((Date.now() - d.getTime()) / 60_000);
    if (min < 1) return '방금';
    if (min < 60) return `${min}분 전`;
    if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
    if (min < 60 * 24 * 7) return `${Math.floor(min / 60 / 24)}일 전`;
  }
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}.`;
}

/** 12840 → 1.2만 */
export const compact = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}만` : n.toLocaleString());
