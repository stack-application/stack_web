import type { Extensions } from '@tiptap/react';
import { Info, Newspaper } from 'lucide-react';
import { insertBlock, SLASH_ITEMS, type SlashItem } from '@/features/posts/editor/slash';
import { RecentPosts } from './RecentPosts';
import { StackInfo } from './StackInfo';

/** 홈에서만 쓰는 블록 (배너 · 버튼 · 링크 등은 글 에디터 공용) */
export const HOME_EXTENSIONS: Extensions = [RecentPosts, StackInfo];

/** 홈 '/' 메뉴: 홈에서 자주 쓰는 블록(새 글 · 배너 · 버튼)이 먼저 */
const FIRST = ['banner', 'button'];
export const HOME_SLASH_ITEMS: SlashItem[] = [
  { id: 'recent', label: '새 글', desc: '게시판의 최근 글', icon: Newspaper, keys: 'recent posts board 새글 최근 게시판 목록', run: insertBlock('recentPosts') },
  {
    id: 'stackInfo',
    label: 'Stack 정보',
    desc: '소개 · 멤버 수 · 글 수 · 개설일 · 가입',
    icon: Info,
    keys: 'stack info about 정보 소개 멤버 개설 가입',
    run: insertBlock('stackInfo'),
  },
  ...SLASH_ITEMS.filter((i) => FIRST.includes(i.id)),
  ...SLASH_ITEMS.filter((i) => !FIRST.includes(i.id)),
];
