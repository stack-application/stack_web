/** Stack(커뮤니티) 관련 타입 — public.stacks / public.stack_members 와 맞춤 */

export interface StackIcon {
  /** 로고 사진 주소 (없으면 이름 첫 글자 + 색) */
  url?: string;
  /** 첫 글자 로고의 배경색 */
  color: string;
}

export interface StackSummary {
  id: string;
  slug: string;
  name: string;
  /** 짧은 소개 (탐색에 보임) */
  description: string | null;
  icon: StackIcon;
  /** 안 읽은 새 글 수 (게시판 단계 전까지 0) */
  unread: number;
  /** 나를 언급한 알림 수 (알림 단계 전까지 0) */
  mentions: number;
  /** 로고 사진 저장 경로 (없으면 첫 글자 로고) */
  logoPath: string | null;
  /** 배너(가로로 긴 대표 사진 · GIF 도) 저장 경로와 주소 (없으면 null) */
  bannerPath: string | null;
  bannerUrl: string | null;
  /** 이 Stack 에서 내 역할 (내 소속 목록일 때만) */
  role?: StackRole;
  /** 삭제 요청 시 완전 삭제 예정 시각 (3일 유예 중일 때만) */
  deletionScheduledFor: string | null;
  /** 가입 방식: 누구나 · 승인 후 · 초대로만 · 가입 중단 */
  joinMode: 'open' | 'approval' | 'invite' | 'closed';
  /** 승인 가입 때 묻는 질문들 (최대 10) */
  joinQuestions: JoinQuestion[];
}

export type StackRole = 'owner' | 'admin' | 'member';

/** 가입 질문 형식: 단답(100자) · 장문(1000자) · 하나 고르기 · 여러 개 고르기 · 동의(체크) */
export type JoinQuestionType = 'short' | 'long' | 'single' | 'multi' | 'agree';
export interface JoinQuestion {
  id: string;
  type: JoinQuestionType;
  title: string;
  description: string;
  required: boolean;
  /** 고르기 형식의 선택지 (2~10개) */
  options: string[];
}
/** 가입 신청 답 (질문마다 그때의 제목 · 형식과 함께) */
export interface JoinAnswer {
  id: string | null;
  type: JoinQuestionType;
  title: string;
  value: string | string[] | boolean | null;
}

export interface StackRow {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  logo_path: string | null;
  logo_color: string;
  banner_path?: string | null;
  deletion_scheduled_for: string | null;
  join_mode: 'open' | 'approval' | 'invite' | 'closed';
  join_questions: JoinQuestion[] | null;
}
