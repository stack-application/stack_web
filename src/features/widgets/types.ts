/** Stack 첫 화면 위젯 — public.stack_widgets 와 맞춤 */

export type WidgetType = 'image' | 'profile' | 'boards' | 'posts' | 'search' | 'button';

/** 기기: 데스크톱(≥1024) · 태블릿(768~1023) · 휴대폰(<768). 위젯 영역 너비 기준 */
export type Device = 'd' | 't' | 'p';

export const DEVICES: { id: Device; label: string; min: number }[] = [
  { id: 'd', label: '데스크톱', min: 1024 },
  { id: 't', label: '태블릿', min: 768 },
  { id: 'p', label: '휴대폰', min: 0 },
];

export const deviceOf = (width: number): Device => (width >= 1024 ? 'd' : width >= 768 ? 't' : 'p');

/** 12칸 격자 위 위치·크기 (칸 단위). 행 높이는 칸 너비의 절반 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 기기별 배치. 태블릿·휴대폰이 없으면 자동 (태블릿 = 데스크톱과 같게, 휴대폰 = 한 줄씩 쌓기) */
export interface WidgetLayout {
  d: Rect;
  t?: Rect | null;
  p?: Rect | null;
}

export interface WidgetRow {
  id: string;
  stack_id: string;
  type: WidgetType;
  sort: number;
  layout: WidgetLayout;
  hide_d: boolean;
  hide_t: boolean;
  hide_p: boolean;
  config: Record<string, unknown>;
  updated_at: string;
}

export const hideKey = (d: Device) => `hide_${d}` as const;
