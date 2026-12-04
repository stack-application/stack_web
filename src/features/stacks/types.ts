/** Stack(커뮤니티) 관련 타입. 데이터 단계에서 Supabase 테이블과 1:1 로 맞춘다. */

export interface StackIcon {
  /** 이모지 아이콘 (없으면 이름 첫 글자) */
  emoji?: string;
  /** 아이콘 배경색 — Stack 운영진이 정하는 값 */
  color: string;
}

export interface StackSummary {
  id: string;
  slug: string;
  name: string;
  icon: StackIcon;
  /** 안 읽은 새 글 수 */
  unread: number;
  /** 나를 언급한 알림 수 */
  mentions: number;
}
