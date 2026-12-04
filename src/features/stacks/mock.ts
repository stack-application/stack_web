/**
 * ⚠ 임시 데이터 — 사이드바 UI 검토용.
 * Stack 테이블을 만드는 단계에서 queries.ts 가 Supabase 를 읽도록 바꾸고 이 파일은 삭제한다.
 */
import type { StackSummary } from './types';

export const MOCK_STACKS: StackSummary[] = [
  { id: 's1', slug: 'stack', name: 'Stack 라운지', icon: { emoji: '🧱', color: '#4169FF' }, unread: 5, mentions: 1 },
  { id: 's2', slug: 'frontend', name: '프론트엔드 개발자 모임', icon: { emoji: '⚛️', color: '#3FA7C9' }, unread: 12, mentions: 0 },
  { id: 's3', slug: 'photo', name: '필름 사진관', icon: { emoji: '📷', color: '#C98A5A' }, unread: 0, mentions: 0 },
  { id: 's4', slug: 'indie', name: '인디게임 제작소', icon: { color: '#8A6FD1' }, unread: 2, mentions: 2 },
];
