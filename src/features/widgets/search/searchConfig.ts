/** 검색창 위젯 설정 (DB private.widget_spec('search') 와 같은 키) */
export interface SearchConfig {
  placeholder: string;
  size: 'sm' | 'md' | 'lg';
  /** 채운 바탕 / 테두리만 */
  look: 'filled' | 'outline';
  radius: number;
  /** 오른쪽 "검색" 버튼 */
  showButton: boolean;
}

export const SEARCH_DEFAULTS: SearchConfig = { placeholder: '검색어를 입력해 주세요', size: 'md', look: 'filled', radius: 12, showButton: false };

export const readSearchConfig = (raw: Record<string, unknown>): SearchConfig => ({ ...SEARCH_DEFAULTS, ...(raw as Partial<SearchConfig>) });
