import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';

/** 칸 배경 색 (정해진 색만 — colors.ts 의 배경 색) */
const background = {
  background: {
    default: null as string | null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-background'),
    renderHTML: (a: { background?: string | null }) => (a.background ? { 'data-background': a.background, style: `background-color: ${a.background}` } : {}),
  },
};

/** 칸 정렬 (가로: 왼쪽 · 가운데 · 오른쪽 / 세로: 위 · 가운데 · 아래). 표시는 CSS 가 data- 값으로 */
const align = {
  align: {
    default: null as string | null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-align'),
    renderHTML: (a: { align?: string | null }) => (a.align ? { 'data-align': a.align } : {}),
  },
  valign: {
    default: null as string | null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-valign'),
    renderHTML: (a: { valign?: string | null }) => (a.valign ? { 'data-valign': a.valign } : {}),
  },
};

const Cell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...background, ...align };
  },
});
const Header = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...background, ...align };
  },
});

/** 표: 행 · 열 넣기/빼기 · 칸 합치기/나누기 · 머리글 · 열 폭 끌어 조절 · 칸 색 · 칸 정렬 (도구는 TableMenu) */
export const TABLE_EXTENSIONS = [
  // renderWrapper: 보기에서도 가로로 넘치면 옆으로 밀어 보게 감쌈
  Table.configure({ resizable: true, renderWrapper: true, cellMinWidth: 64, lastColumnResizable: false, HTMLAttributes: { class: 'post-table' } }),
  TableRow,
  Header,
  Cell,
];
