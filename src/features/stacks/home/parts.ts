import { useMemo } from 'react';
import type { WidgetRow, WidgetType } from '@/features/widgets/types';
import type { StackSummary } from '../types';

/**
 * Stack 첫 화면 부품 (정해진 배치). 게시판 목록 · 검색창이 글 목록 · 글쓰기에 이어져 있음
 * (고른 게시판 · 검색어는 부품 id 로 주고받음 — src/features/widgets/links.ts).
 */
export function useStackParts(stack: StackSummary) {
  return useMemo(() => {
    const id = (k: string) => `${stack.id}:${k}`;
    const row = (k: string, type: WidgetType, config: Record<string, unknown>): WidgetRow => ({
      id: id(k),
      stack_id: stack.id,
      type,
      sort: 0,
      layout: { d: { x: 0, y: 0, w: 1, h: 1 } },
      hide_d: false,
      hide_t: false,
      hide_p: false,
      config,
      updated_at: '',
    });
    const nav = id('boards');
    const search = id('search');
    const parts = {
      nav: row('boards', 'boards', {
        title: '',
        orientation: 'vertical',
        surface: 'plain',
        size: 'md',
        highlight: 'soft',
        dividers: false,
        showAll: true,
        allLabel: '전체 글',
        showGroups: true,
        showIcons: true,
      }),
      search: row('search', 'search', { placeholder: '글 검색', size: 'sm', look: 'outline', radius: 8 }),
      write: row('write', 'button', {
        label: '글쓰기',
        icon: 'square-pen',
        action: 'write',
        boardSource: 'link',
        inBoard: nav,
        look: 'accent',
        size: 'sm',
        fullWidth: true,
        radius: 10,
      }),
      posts: row('posts', 'posts', {
        source: 'link',
        inBoard: nav,
        inQuery: search,
        showWrite: true,
        view: 'table',
        perPage: 20,
        // 상자 없이 화면에 바로, 내려가면 이어서 불러옴
        surface: 'plain',
        paging: 'infinite',
      }),
      // 사이드바 아래: 이름 · 역할 · 가입일만 간결하게
      profile: row('profile', 'profile', {
        title: '',
        layout: 'horizontal',
        avatarSize: 'sm',
        surface: 'plain',
        showVisits: false,
        showPosts: false,
        showComments: false,
        showLikes: false,
      }),
    };
    return { ...parts, list: [parts.nav, parts.search, parts.write, parts.posts, parts.profile] };
  }, [stack.id]);
}
export type StackParts = ReturnType<typeof useStackParts>;
