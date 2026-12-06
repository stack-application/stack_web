import { Extension, mergeAttributes, Node, type Editor } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { profileHref } from '@/features/profile/publicProfile';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { Layer } from '@/components/ui/Layer';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { Spinner } from '@/components/ui/Spinner';
import { UserAvatar } from '@/components/UserAvatar';
import { NameTag } from '@/features/looks/NameTag';
import { avatarOf } from '@/features/stacks/members/api';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { supabase } from '@/lib/supabase';

/**
 * @이름 부르기: '@' 를 치면 사람 고르기 (그 Stack 멤버 먼저) → 이름표(mention) 블록.
 * 이름표는 프로필로 가는 링크. 부른 사람에게는 서버가 알림 (글 · 댓글)
 */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
const BASE = import.meta.env.BASE_URL;

export const Mention = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  addAttributes() {
    return {
      id: { default: '', parseHTML: (el) => el.getAttribute('data-id') ?? '', renderHTML: (a) => ({ 'data-id': a.id }) },
      handle: { default: '', parseHTML: (el) => el.getAttribute('data-handle') ?? '', renderHTML: (a) => ({ 'data-handle': a.handle }) },
      label: { default: '', parseHTML: (el) => el.getAttribute('data-label') ?? '', renderHTML: (a) => ({ 'data-label': a.label }) },
    };
  },
  parseHTML: () => [{ tag: 'a[data-mention]' }],
  // 복사 · 붙여넣기용 (화면에서는 아래 이름표로 그림)
  renderHTML: ({ node, HTMLAttributes }) => [
    'a',
    mergeAttributes(HTMLAttributes, { 'data-mention': '', class: 'mention', href: `${BASE}u/${node.attrs.handle}` }),
    `@${node.attrs.label}`,
  ],
  renderText: ({ node }) => `@${node.attrs.label}`,
  addNodeView: () => ReactNodeViewRenderer(MentionChip, { as: 'span', className: 'mention-chip-wrap' }),
});

// ── 이름표: 지금 프로필 사진 · 이름 (그 화면에 나온 사람들을 한 번에 불러옴) ──
type ChipPerson = { handle: string; name: string; avatarUrl: string | null };
let queue = new Map<string, ((p: ChipPerson | null) => void)[]>();
function loadPerson(id: string) {
  return new Promise<ChipPerson | null>((resolve) => {
    const first = queue.size === 0;
    queue.set(id, [...(queue.get(id) ?? []), resolve]);
    if (!first) return;
    setTimeout(async () => {
      const batch = queue;
      queue = new Map();
      const ids = [...batch.keys()];
      const { data } = await supabase
        .from('profiles')
        .select('id, handle, display_name, avatar_url, avatar_path')
        .in('id', ids)
        .returns<{ id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null }[]>();
      const found = new Map((data ?? []).map((r) => [r.id, { handle: r.handle, name: r.display_name, avatarUrl: avatarOf(r) }]));
      for (const [k, fns] of batch) fns.forEach((f) => f(found.get(k) ?? null));
    }, 0);
  });
}

function MentionChip({ node, editor }: NodeViewProps) {
  const id = String(node.attrs.id ?? '');
  const live = useQuery({ queryKey: ['profile', 'chip', id], queryFn: () => loadPerson(id), staleTime: 5 * 60_000, enabled: UUID_RE.test(id) });
  // 불러오기 전 · 탈퇴한 사람은 넣을 때의 이름으로
  const p: ChipPerson = live.data ?? { handle: String(node.attrs.handle ?? ''), name: String(node.attrs.label ?? ''), avatarUrl: null };
  const chip = (
    <>
      <UserAvatar name={p.name} url={p.avatarUrl} className="mention-chip-avatar" />
      <span className="mention-chip-name">{p.name}</span>
    </>
  );
  return (
    <NodeViewWrapper as="span" className="mention-chip-wrap" contentEditable={false}>
      {editor.isEditable || !live.data ? (
        <span className="mention-chip">{chip}</span>
      ) : (
        <Link to={profileHref(p.handle)} className="mention-chip" onClick={(e) => e.stopPropagation()}>
          {chip}
        </Link>
      )}
    </NodeViewWrapper>
  );
}

export interface MentionPerson {
  id: string;
  handle: string;
  name: string;
  avatarUrl: string | null;
  member: boolean;
}

// 같은 말을 다시 찾지 않게 (Stack + 찾는 말)
const cache = new Map<string, MentionPerson[]>();
async function candidates(stackId: string, term: string): Promise<MentionPerson[]> {
  const key = `${stackId}|${term}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { data, error } = await supabase.rpc('mention_candidates', { p_stack: stackId || null, p_term: term });
  if (error) return [];
  const list = ((data ?? []) as { id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null; member: boolean }[]).map(
    (r) => ({ id: r.id, handle: r.handle, name: r.display_name, avatarUrl: avatarOf(r), member: r.member }),
  );
  cache.set(key, list);
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  return list;
}

interface MentionState {
  open: boolean;
  loading: boolean;
  query: string;
  items: MentionPerson[];
  index: number;
  rect: DOMRect | null;
  pick: ((p: MentionPerson) => void) | null;
  owner: Editor | null;
}
const useMentionMenu = create<MentionState>()(() => ({ open: false, loading: false, query: '', items: [], index: 0, rect: null, pick: null, owner: null }));

/** '@' 로 사람 고르기 (stackId: 그 Stack 멤버를 먼저) */
export const MentionSuggest = Extension.create<{ stackId: string }>({
  name: 'mentionSuggest',
  addOptions() {
    return { stackId: '' };
  },
  addProseMirrorPlugins() {
    const stackId = this.options.stackId;
    let seq = 0;
    return [
      Suggestion<MentionPerson>({
        pluginKey: new PluginKey('mentionSuggest'),
        editor: this.editor,
        char: '@',
        allowSpaces: false,
        // 코드 안 · 글자 바로 뒤(메일 주소 등)에서는 그냥 '@'
        allowedPrefixes: [' ', '(', ' '],
        allow: ({ state }) => !state.selection.$from.parent.type.spec.code,
        items: async ({ query }) => {
          const n = ++seq;
          useMentionMenu.setState({ loading: true, query });
          const list = await candidates(stackId, query.slice(0, 30));
          if (n === seq) useMentionMenu.setState({ loading: false });
          return list;
        },
        command: ({ editor, range, props }) =>
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: 'mention', attrs: { id: props.id, handle: props.handle, label: props.name } },
              { type: 'text', text: ' ' },
            ])
            .run(),
        render: () => {
          const update = (p: SuggestionProps<MentionPerson>) =>
            useMentionMenu.setState((s) => ({
              open: true,
              query: p.query,
              items: p.items,
              index: Math.min(s.open ? s.index : 0, Math.max(0, p.items.length - 1)),
              rect: p.clientRect?.() ?? null,
              pick: (person) => p.command(person),
              owner: p.editor,
            }));
          return {
            onStart: (p) => {
              useMentionMenu.setState({ index: 0 });
              update(p);
            },
            onUpdate: update,
            onKeyDown: ({ event }: SuggestionKeyDownProps) => {
              const s = useMentionMenu.getState();
              if (!s.open) return false;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const n = s.items.length;
                if (!n) return true;
                useMentionMenu.setState({ index: (s.index + (event.key === 'ArrowDown' ? 1 : -1) + n) % n });
                return true;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                const item = s.items[s.index];
                if (!item) return false;
                s.pick?.(item);
                return true;
              }
              if (event.key === 'Escape') {
                useMentionMenu.setState({ open: false });
                return true;
              }
              return false;
            },
            onExit: () => useMentionMenu.setState({ open: false, rect: null, pick: null, owner: null, loading: false }),
          };
        },
      }),
    ];
  },
});

/** 사람 고르기 (커서 아래, 자리가 없으면 위로) */
export function MentionMenu({ editor }: { editor: Editor }) {
  const { open: anyOpen, loading, query, items, index, rect, pick, owner } = useMentionMenu();
  const open = anyOpen && owner === editor;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [index]);
  const H = 300;
  const below = rect ? rect.bottom + H + 12 < window.innerHeight : true;
  const style = rect
    ? { left: Math.max(8, Math.min(rect.left, window.innerWidth - 268)), ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) }
    : undefined;
  const state = items.length ? 'list' : loading ? 'loading' : 'empty';

  return (
    <Layer>
      <AnimatePresence>
        {open && rect && (
          <motion.div
            role="listbox"
            aria-label="부를 사람"
            // Enter 로 보내기 · 줄바꿈 대신 고르기가 되게 (블록 메뉴와 같은 표시)
            data-slash-menu
            className="fixed z-[120] w-[260px] overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[0_16px_40px_rgb(0_0_0/0.3)]"
            style={style}
            initial={{ opacity: 0, y: below ? -4 : 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={spring.snappy}
            onMouseDown={(e) => e.preventDefault()}
          >
            <ScrollArea ref={list} outerClassName="max-h-[300px]" className="p-1.5">
              <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-text-subtle">{query ? '사람' : '이 Stack 멤버'}</p>
              {state === 'list' ? (
                items.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    data-index={i}
                    aria-selected={i === index}
                    onMouseEnter={() => useMentionMenu.setState({ index: i })}
                    onClick={() => pick?.(p)}
                    className={cn('relative flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left', i === index ? 'text-text' : 'text-text-muted')}
                  >
                    {i === index && <motion.span layoutId="mention-active" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />}
                    <UserAvatar userId={p.id} name={p.name} url={p.avatarUrl} className="relative z-[1] size-7 text-[12px]" />
                    <span className="relative z-[1] min-w-0 flex-1">
                      <NameTag userId={p.id} name={p.name} className="flex text-[13px] font-medium" />
                      <span className="block truncate text-[11px] text-text-subtle">@{p.handle}</span>
                    </span>
                    {p.member && <span className="relative z-[1] shrink-0 text-[10.5px] text-text-subtle">멤버</span>}
                  </button>
                ))
              ) : state === 'loading' ? (
                <p className="flex items-center gap-2 px-2 py-3 text-[13px] text-text-subtle">
                  <Spinner className="size-3.5" />
                  찾는 중…
                </p>
              ) : (
                <p className="px-2 py-3 text-[13px] text-text-subtle">{query ? '찾는 사람이 없어요' : '이름이나 아이디를 써 보세요'}</p>
              )}
            </ScrollArea>
          </motion.div>
        )}
      </AnimatePresence>
    </Layer>
  );
}
