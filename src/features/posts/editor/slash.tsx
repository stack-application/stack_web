import { Extension, type Editor, type Range } from '@tiptap/core';
import { ScrollArea } from '@/components/ui/ScrollArea';
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';
import { AnimatePresence, motion } from 'motion/react';
import {
  Table2,
  BarChart3,
  CheckSquare,
  ChevronRightSquare,
  Code2,
  GalleryHorizontal,
  Link2,
  MessageSquareWarning,
  MousePointerClick,
  Paperclip,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  LayoutGrid,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { Layer } from '@/components/ui/Layer';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { newPollAttrs } from './blocks/Poll';

/** '/' 로 넣는 블록 */
export interface SlashItem {
  id: string;
  label: string;
  desc: string;
  icon: LucideIcon;
  /** 찾기용 (영어 · 줄임말) */
  keys: string;
  /** 마크다운 단축키 안내 */
  hint?: string;
  run: (editor: Editor, range: Range) => void;
}

/** 블록 하나 넣기 ('/' 자리를 지우고) */
export const insertBlock =
  (type: string, attrs: Record<string, unknown> = {}): SlashItem['run'] =>
  (e, r) =>
    e.chain().focus().deleteRange(r).insertContent({ type, attrs }).run();

/** 사진 넣기는 파일 고르기가 필요해서 에디터 쪽에서 연결 */
/** 에디터마다 따로 (한 화면에 에디터가 여럿일 수 있음 — 댓글 등) */
export const slashImage = new WeakMap<Editor, () => void>();
/** 파일 넣기 (고르면 사진은 사진 블록, 나머지는 파일 블록) */
export const slashFile = new WeakMap<Editor, () => void>();
/** '/' 갤러리 → 사진 여러 장 고르기 (PostEditor 가 등록) */
export const slashGallery = new WeakMap<Editor, () => void>();

export const SLASH_ITEMS: SlashItem[] = [
  {
    id: 'p',
    label: '텍스트',
    desc: '그냥 글',
    icon: Pilcrow,
    keys: 'text paragraph p 본문 글',
    run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run(),
  },
  {
    id: 'h1',
    label: '제목 1',
    desc: '큰 제목',
    icon: Heading1,
    keys: 'h1 heading title 제목',
    hint: '#',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: '제목 2',
    desc: '중간 제목',
    icon: Heading2,
    keys: 'h2 heading 제목',
    hint: '##',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: '제목 3',
    desc: '작은 제목',
    icon: Heading3,
    keys: 'h3 heading 제목',
    hint: '###',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run(),
  },
  {
    id: 'ul',
    label: '글머리 목록',
    desc: '점으로 나열',
    icon: List,
    keys: 'bullet list ul 목록 리스트',
    hint: '-',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run(),
  },
  {
    id: 'ol',
    label: '번호 목록',
    desc: '번호로 나열',
    icon: ListOrdered,
    keys: 'number ordered list ol 번호 목록',
    hint: '1.',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run(),
  },
  {
    id: 'todo',
    label: '할 일 목록',
    desc: '체크할 수 있는 목록',
    icon: CheckSquare,
    keys: 'todo task check 할일 체크',
    hint: '[]',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run(),
  },
  {
    id: 'quote',
    label: '인용',
    desc: '인용한 글',
    icon: Quote,
    keys: 'quote blockquote 인용',
    hint: '>',
    run: (e, r) => e.chain().focus().deleteRange(r).setBlockquote().run(),
  },
  {
    id: 'code',
    label: '코드',
    desc: '코드 블록',
    icon: Code2,
    keys: 'code 코드',
    hint: '```',
    run: (e, r) => e.chain().focus().deleteRange(r).setCodeBlock().run(),
  },
  {
    id: 'table',
    label: '표',
    desc: '행 · 열 · 칸 합치기 · 나누기',
    icon: Table2,
    keys: 'table grid sheet 표 테이블 엑셀 칸',
    run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'callout',
    label: '콜아웃',
    desc: '아이콘과 색으로 눈에 띄는 안내 상자',
    icon: MessageSquareWarning,
    keys: 'callout note tip info 콜아웃 강조 안내 팁 상자',
    run: (e, r) => e.chain().focus().deleteRange(r).wrapIn('callout').run(),
  },
  {
    id: 'toggle',
    label: '토글',
    desc: '눌러서 펼치는 내용',
    icon: ChevronRightSquare,
    keys: 'toggle details fold 토글 접기 펼치기',
    // 새 토글은 펼친 채로 (제목에서 Enter 를 누르면 바로 안쪽에 쓰게)
    run: (e, r) =>
      e
        .chain()
        .focus()
        .deleteRange(r)
        .setDetails()
        .command(({ tr }) => {
          const $f = tr.selection.$from;
          for (let d = $f.depth; d > 0; d--)
            if ($f.node(d).type.name === 'details') {
              tr.setNodeAttribute($f.before(d), 'open', true);
              break;
            }
          return true;
        })
        .run(),
  },
  { id: 'link', label: '링크', desc: '주소를 상자로', icon: Link2, keys: 'link url bookmark 링크 주소 북마크', run: insertBlock('linkCard') },
  { id: 'button', label: '버튼', desc: '누르면 주소가 열림', icon: MousePointerClick, keys: 'button 버튼', run: insertBlock('linkButton') },
  {
    id: 'banner',
    label: '배너',
    desc: '넘어가는 사진 · 광고 · 이벤트',
    icon: GalleryHorizontal,
    keys: 'banner ad slide 배너 광고 슬라이드 이벤트',
    run: insertBlock('banner'),
  },
  {
    id: 'hr',
    label: '구분선',
    desc: '가로줄',
    icon: Minus,
    keys: 'divider hr line 구분선 줄',
    hint: '---',
    run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run(),
  },
  {
    id: 'image',
    label: '사진',
    desc: '사진 올리기 · GIF 도',
    icon: ImageIcon,
    keys: 'image photo picture gif 사진 이미지 그림',
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      slashImage.get(e)?.();
    },
  },
  {
    id: 'gallery',
    label: '갤러리',
    desc: '사진 여러 장을 한 묶음으로',
    icon: LayoutGrid,
    keys: 'gallery album photos images grid 갤러리 사진 여러장 앨범 묶음',
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      slashGallery.get(e)?.();
    },
  },
  {
    id: 'file',
    label: '파일',
    desc: '문서 · 압축 · 소리 · 영상, 25MB 까지',
    icon: Paperclip,
    keys: 'file attach upload pdf zip 파일 첨부 문서',
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      slashFile.get(e)?.();
    },
  },
];

/** 글쓰기 '/' 메뉴: 기본 블록 + 투표 (투표는 글에만 — 결과가 글에 묶임) */
export const POST_SLASH_ITEMS: SlashItem[] = [
  ...SLASH_ITEMS.slice(0, SLASH_ITEMS.findIndex((i) => i.id === 'link')),
  {
    id: 'poll',
    label: '투표',
    desc: '질문과 선택지, 결과는 실시간으로',
    icon: BarChart3,
    keys: 'poll vote survey 투표 설문 선택',
    run: (e, r) => e.chain().focus().deleteRange(r).insertContent({ type: 'poll', attrs: newPollAttrs() }).run(),
  },
  ...SLASH_ITEMS.slice(SLASH_ITEMS.findIndex((i) => i.id === 'link')),
];

/** 댓글 '/' 메뉴: 글 · 목록 · 인용 · 코드 · 사진만 */
export const COMMENT_SLASH_ITEMS = SLASH_ITEMS.filter((i) => ['p', 'ul', 'ol', 'quote', 'code', 'image'].includes(i.id));
/** 메시지 '/' 메뉴: 댓글 것 + 파일 */
export const MESSAGE_SLASH_ITEMS = SLASH_ITEMS.filter((i) => ['p', 'ul', 'ol', 'quote', 'code', 'image', 'file'].includes(i.id));

const matches = (items: SlashItem[], q: string) => {
  const s = q.trim().toLowerCase();
  if (!s) return items;
  return items.filter((i) => i.label.toLowerCase().includes(s) || i.keys.toLowerCase().includes(s));
};

/** 메뉴 상태 (에디터 바깥에 그림) */
interface SlashState {
  open: boolean;
  items: SlashItem[];
  index: number;
  rect: DOMRect | null;
  pick: ((item: SlashItem) => void) | null;
  /** 메뉴를 연 에디터 (그 에디터의 메뉴만 보임) */
  owner: Editor | null;
}
export const useSlash = create<SlashState>()(() => ({ open: false, items: [], index: 0, rect: null, pick: null, owner: null }));

/** '/' 를 치면 블록 메뉴 */
export const SlashCommand = Extension.create<{ items: SlashItem[] }>({
  name: 'slashCommand',
  addOptions() {
    return { items: SLASH_ITEMS };
  },
  addProseMirrorPlugins() {
    const all = this.options.items;
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        // 코드 블록 안에서는 그냥 '/'
        allow: ({ state }) => !state.selection.$from.parent.type.spec.code,
        items: ({ query }) => matches(all, query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          const update = (p: SuggestionProps<SlashItem>) =>
            useSlash.setState((s) => ({
              open: true,
              items: p.items,
              index: Math.min(s.open ? s.index : 0, Math.max(0, p.items.length - 1)),
              rect: p.clientRect?.() ?? null,
              pick: (item) => p.command(item),
              owner: p.editor,
            }));
          return {
            onStart: (p) => {
              useSlash.setState({ index: 0 });
              update(p);
            },
            onUpdate: update,
            onKeyDown: ({ event }: SuggestionKeyDownProps) => {
              const s = useSlash.getState();
              if (!s.open) return false;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const n = s.items.length;
                if (!n) return true;
                useSlash.setState({ index: (s.index + (event.key === 'ArrowDown' ? 1 : -1) + n) % n });
                return true;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                const item = s.items[s.index];
                if (!item) return false;
                s.pick?.(item);
                return true;
              }
              if (event.key === 'Escape') {
                useSlash.setState({ open: false });
                return true;
              }
              return false;
            },
            onExit: () => useSlash.setState({ open: false, rect: null, pick: null, owner: null }),
          };
        },
      }),
    ];
  },
});

/** 블록 메뉴 (커서 아래, 자리가 없으면 위로) */
export function SlashMenu({ editor }: { editor: Editor }) {
  const { open: anyOpen, items, index, rect, pick, owner } = useSlash();
  const open = anyOpen && owner === editor;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [index]);
  const H = 320;
  const below = rect ? rect.bottom + H + 12 < window.innerHeight : true;
  const style = rect
    ? { left: Math.min(rect.left, window.innerWidth - 300), ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) }
    : undefined;

  return (
    <Layer>
      <AnimatePresence>
        {open && rect && (
          <motion.div
            role="listbox"
            aria-label="블록 넣기"
            data-slash-menu
            className="fixed z-[120] w-[280px] overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[0_16px_40px_rgb(0_0_0/0.3)]"
            style={style}
            initial={{ opacity: 0, y: below ? -4 : 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={spring.snappy}
            onMouseDown={(e) => e.preventDefault()}
          >
            <ScrollArea ref={list} outerClassName="max-h-[320px]" className="p-1.5">
              <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-text-subtle">블록</p>
              {items.length === 0 ? (
                <p className="px-2 py-3 text-[13px] text-text-subtle">찾는 블록이 없어요</p>
              ) : (
                items.map((it, i) => (
                  <button
                    key={it.id}
                    type="button"
                    role="option"
                    data-index={i}
                    aria-selected={i === index}
                    onMouseEnter={() => useSlash.setState({ index: i })}
                    onClick={() => pick?.(it)}
                    className={cn('relative flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left', i === index ? 'text-text' : 'text-text-muted')}
                  >
                    {i === index && <motion.span layoutId="slash-active" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />}
                    <span className="relative z-[1] grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-bg">
                      <it.icon className="size-4" />
                    </span>
                    <span className="relative z-[1] min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">{it.label}</span>
                      <span className="block truncate text-[11px] text-text-subtle">{it.desc}</span>
                    </span>
                    {it.hint && <kbd className="relative z-[1] shrink-0 text-[11px] text-text-subtle">{it.hint}</kbd>}
                  </button>
                ))
              )}
            </ScrollArea>
          </motion.div>
        )}
      </AnimatePresence>
    </Layer>
  );
}
