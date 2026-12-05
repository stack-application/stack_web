/** 버튼 위젯 설정 (DB private.widget_spec('button') 와 같은 키) */
export interface ButtonConfig {
  label: string;
  /** 아이콘 이름 */
  icon: string;
  showIcon: boolean;
  /** 글쓰기 / 링크 열기 */
  action: 'write' | 'link';
  /** 글쓰기: 연결된 게시판 목록이 고른 게시판 / 정한 게시판 */
  boardSource: 'link' | 'board';
  inBoard: string | null;
  boardId: string | null;
  linkUrl: string | null;
  linkNewTab: boolean;
  /** 강조 색 / 회색 / 테두리 / 옅은 강조 */
  look: 'accent' | 'neutral' | 'outline' | 'soft';
  size: 'sm' | 'md' | 'lg';
  fullWidth: boolean;
  align: 'left' | 'center' | 'right';
  radius: number;
}

export const BUTTON_DEFAULTS: ButtonConfig = {
  label: '글쓰기',
  icon: 'square-pen',
  showIcon: true,
  action: 'write',
  boardSource: 'link',
  inBoard: null,
  boardId: null,
  linkUrl: null,
  linkNewTab: true,
  look: 'accent',
  size: 'md',
  fullWidth: true,
  align: 'center',
  radius: 12,
};

export const readButtonConfig = (raw: Record<string, unknown>): ButtonConfig => ({ ...BUTTON_DEFAULTS, ...(raw as Partial<ButtonConfig>) });
