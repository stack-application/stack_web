import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Bell, Compass, CornerDownLeft, FileText, MessageCircle, Newspaper, Plus, Search, Settings, Users } from 'lucide-react';
import { UserAvatar } from '@/components/UserAvatar';
import { avatarOf } from '@/features/stacks/members/api';
import { stackLogoUrl } from '@/features/stacks/queries';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { StackAvatar } from '@/components/StackAvatar';
import { Spinner } from '@/components/ui/Spinner';
import { STACK_COLUMNS, STACK_GROUPS, toSummary, useMyStacks } from '@/features/stacks/queries';
import { prefetchBoards } from '@/features/stacks/boards/api';
import type { StackRow, StackSummary } from '@/features/stacks/types';
import { modLabel } from '@/hooks/useHotkey';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { supabase } from '@/lib/supabase';

/** 검색 팝업 열림 상태 (어디서든 열 수 있게) */
export const useSearchPalette = create<{ open: boolean; setOpen: (v: boolean) => void }>()((set) => ({ open: false, setOpen: (open) => set({ open }) }));
export const openSearch = () => useSearchPalette.getState().setOpen(true);

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  to: string;
}

const PAGES: Omit<Item, 'group'>[] = [
  { id: 'p:/', label: '피드', icon: <Newspaper className="size-4" />, to: '/' },
  { id: 'p:/notifications', label: '알림', icon: <Bell className="size-4" />, to: '/notifications' },
  { id: 'p:/explore', label: 'Stack 탐색', icon: <Compass className="size-4" />, to: '/explore' },
  { id: 'p:/messages', label: '메시지', icon: <MessageCircle className="size-4" />, to: '/messages' },
  { id: 'p:/friends', label: '친구', icon: <Users className="size-4" />, to: '/friends' },
  { id: 'p:/new', label: 'Stack 만들기', icon: <Plus className="size-4" />, to: '/new' },
  { id: 'p:/settings', label: '설정', icon: <Settings className="size-4" />, to: '/settings' },
];

/** 검색어를 서버 필터에 안전하게 (PostgREST or 구문을 깨는 문자 제거) */
const cleanTerm = (q: string) =>
  q
    .replace(/[,()*%_\\:."']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);

async function searchStacks(term: string, signal: AbortSignal): Promise<StackSummary[]> {
  const t = cleanTerm(term);
  if (!t) return [];
  const { data, error } = await supabase
    .from('stacks')
    .select(STACK_COLUMNS)
    .is('deletion_scheduled_for', null)
    .or(`name.ilike.*${t}*,slug.ilike.*${t}*`)
    .order('created_at', { ascending: false })
    .limit(8)
    .abortSignal(signal)
    .returns<StackRow[]>();
  if (error) throw error;
  return data.map((s) => toSummary(s));
}

/** 글 찾기: 제목 · 본문 (읽을 수 있는 글만 — 읽기 정책이 거름, 가린 글 · 삭제 예정 Stack 은 뺌) */
async function searchPosts(term: string, signal: AbortSignal) {
  const t = cleanTerm(term);
  if (!t) return [];
  const { data, error } = await supabase
    .from('stack_posts')
    .select('id, title, stack:stacks!stack_id(slug, name, logo_path, logo_color, deletion_scheduled_for)')
    .is('hidden_at', null)
    .or(`title.ilike.*${t}*,body_text.ilike.*${t}*`)
    .order('created_at', { ascending: false })
    .limit(8)
    .abortSignal(signal)
    .returns<{ id: string; title: string; stack: { slug: string; name: string; logo_path: string | null; logo_color: string; deletion_scheduled_for: string | null } | null }[]>();
  if (error) throw error;
  return data
    .filter((p) => p.stack && !p.stack.deletion_scheduled_for)
    .slice(0, 6)
    .map((p) => ({ id: p.id, title: p.title, stack: { slug: p.stack!.slug, name: p.stack!.name, icon: { url: p.stack!.logo_path ? stackLogoUrl(p.stack!.logo_path) : undefined, color: p.stack!.logo_color } } }));
}

/** 사람 찾기: 이름 · 아이디 */
async function searchPeople(term: string, signal: AbortSignal) {
  const t = cleanTerm(term);
  if (!t) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id, handle, display_name, avatar_url, avatar_path')
    .or(`display_name.ilike.*${t}*,handle.ilike.*${t}*`)
    .limit(5)
    .abortSignal(signal)
    .returns<{ id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null }[]>();
  if (error) throw error;
  return data.map((p) => ({ id: p.id, handle: p.handle, name: p.display_name, avatarUrl: avatarOf(p) }));
}

const stackIcon = (s: StackSummary) => (
  <span className="block size-5 overflow-hidden rounded-md text-[10px]">
    <StackAvatar name={s.name} icon={s.icon} />
  </span>
);

/** 빠른 검색 팝업: 바로가기 · 내 Stack · Stack 찾기. 방향키 + Enter, Esc 닫기 */
export function SearchPalette() {
  const open = useSearchPalette((s) => s.open);
  const setOpen = useSearchPalette((s) => s.setOpen);
  return createPortal(<AnimatePresence>{open && <Palette onClose={() => setOpen(false)} />}</AnimatePresence>, document.body);
}

function Palette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);
  const { data: mine = [] } = useMyStacks();

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q), 200);
    return () => window.clearTimeout(t);
  }, [q]);

  const remote = useQuery({
    queryKey: ['search', 'stacks', cleanTerm(debounced)],
    queryFn: ({ signal }) => searchStacks(debounced, signal),
    enabled: cleanTerm(debounced).length > 0,
    staleTime: 15_000,
  });
  // 글 · 사람은 두 글자부터 (한 글자는 너무 많이 걸려서)
  const deep = cleanTerm(debounced).length >= 2;
  const posts = useQuery({
    queryKey: ['search', 'posts', cleanTerm(debounced)],
    queryFn: ({ signal }) => searchPosts(debounced, signal),
    enabled: deep,
    staleTime: 15_000,
  });
  const people = useQuery({
    queryKey: ['search', 'people', cleanTerm(debounced)],
    queryFn: ({ signal }) => searchPeople(debounced, signal),
    enabled: deep,
    staleTime: 15_000,
  });

  const items = useMemo<Item[]>(() => {
    const term = q.trim().toLowerCase();
    const match = (s: string) => s.toLowerCase().includes(term);
    const pages = PAGES.filter((p) => !term || match(p.label)).map((p) => ({ ...p, group: '바로가기' }));
    const myStacks = mine
      .filter((s) => !term || match(s.name) || match(s.slug))
      .slice(0, term ? 8 : 5)
      .map((s) => ({
        id: `m:${s.id}`,
        group: STACK_GROUPS.find((g) => g.role === s.role)?.label ?? '내 Stack',
        label: s.name,
        hint: s.deletionScheduledFor ? '삭제 예정' : `/s/${s.slug}`,
        icon: stackIcon(s),
        to: `/s/${s.slug}`,
      }));
    const mineIds = new Set(mine.map((s) => s.id));
    const found = term
      ? (remote.data ?? [])
          .filter((s) => !mineIds.has(s.id))
          .map((s) => ({ id: `r:${s.id}`, group: 'Stack 찾기', label: s.name, hint: `/s/${s.slug}`, icon: stackIcon(s), to: `/s/${s.slug}` }))
      : [];
    const postItems: Item[] = term
      ? (posts.data ?? []).map((p) => ({
          id: `t:${p.id}`,
          group: '글',
          label: p.title || '제목 없음',
          hint: p.stack.name,
          icon: <FileText className="size-4" />,
          to: `/s/${p.stack.slug}/p/${p.id}`,
        }))
      : [];
    const peopleItems: Item[] = term
      ? (people.data ?? []).map((p) => ({
          id: `u:${p.id}`,
          group: '사람',
          label: p.name,
          hint: `@${p.handle}`,
          icon: <UserAvatar userId={p.id} name={p.name} url={p.avatarUrl} className="size-5 text-[10px]" />,
          to: `/u/${p.handle}`,
        }))
      : [];
    // 내 소속은 묶음 순서(내 · 함께 운영 · 가입)대로
    const order = (s: Item) => STACK_GROUPS.findIndex((g) => g.label === s.group);
    return [...myStacks.sort((a, b) => order(a) - order(b)), ...found, ...postItems, ...peopleItems, ...pages];
  }, [q, mine, remote.data, posts.data, people.data]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const go = (item: Item | undefined) => {
    if (!item) return;
    // Stack 이면 게시판을 미리 불러 둠 (들어가자마자 첫 화면)
    if (/^[mr]:/.test(item.id)) prefetchBoards(qc, item.id.slice(2));
    onClose();
    navigate(item.to);
  };

  const groups = [...new Set(items.map((i) => i.group))];
  const searching = cleanTerm(q).length > 0 && (remote.isFetching || posts.isFetching || people.isFetching || q !== debounced);

  return (
    <div className="fixed inset-0 z-[115] flex justify-center px-3 pt-[max(12px,env(safe-area-inset-top))] sm:pt-[12vh]">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-black/45"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="검색"
        className="relative flex h-fit max-h-[min(70dvh,560px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.35)]"
        initial={{ opacity: 0, y: -12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.14 } }}
        transition={spring.smooth}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!items.length) return;
            setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
          } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            go(items[active]);
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="size-[18px] shrink-0 text-text-subtle" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Stack · 글 · 사람 · 페이지 찾기"
            aria-label="검색어"
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-text-subtle"
          />
          <AnimatePresence>
            {searching && (
              <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}>
                <Spinner className="size-4 text-text-subtle" />
              </motion.span>
            )}
          </AnimatePresence>
          <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 font-sans text-[11px] text-text-subtle sm:block">Esc</kbd>
        </div>

        <ScrollArea ref={listRef} outerClassName="flex-1" className="p-2" role="listbox" aria-label="검색 결과">
          <LayoutGroup id="search-results">
            <AnimatePresence mode="popLayout" initial={false}>
              {items.length === 0 ? (
                <motion.p
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="px-3 py-10 text-center text-sm text-text-subtle"
                >
                  {searching ? '찾는 중…' : `‘${q.trim()}’ 에 맞는 결과가 없어요`}
                </motion.p>
              ) : (
                groups.map((g) => (
                  <motion.div key={g} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={spring.snappy}>
                    <p className="px-3 pt-2 pb-1 text-[11px] font-medium text-text-subtle">{g}</p>
                    {items.map((item, index) =>
                      item.group !== g ? null : (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={index === active}
                          data-index={index}
                          onMouseMove={() => setActive(index)}
                          onClick={() => go(item)}
                          className={cn(
                            'relative flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] transition-colors duration-100',
                            index === active ? 'text-text' : 'text-text-muted',
                          )}
                        >
                          {index === active && (
                            // 선택 표시 안에 ↵ 를 넣어 같이 미끄러지게
                            <motion.span
                              layoutId="search-active"
                              className="absolute inset-0 z-0 flex items-center justify-end rounded-lg bg-surface-2 pr-3"
                              transition={spring.snappy}
                            >
                              <CornerDownLeft className="size-3.5 text-text-subtle" />
                            </motion.span>
                          )}
                          <span className="relative z-[1] grid size-5 shrink-0 place-items-center">{item.icon}</span>
                          <span className="relative z-[1] min-w-0 flex-1 truncate">{item.label}</span>
                          {item.hint && <span className="relative z-[1] hidden truncate text-xs text-text-subtle sm:block">{item.hint}</span>}
                          {/* ↵ 자리 (모든 줄에 같은 폭을 비워 둬서 글자가 밀리지 않게) */}
                          <span aria-hidden className="w-3.5 shrink-0" />
                        </button>
                      ),
                    )}
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </LayoutGroup>
        </ScrollArea>

        <div className="hidden items-center gap-4 border-t border-border px-4 py-2 text-[11px] text-text-subtle sm:flex">
          <span>↑↓ 이동</span>
          <span>Enter 열기</span>
          <span className="ml-auto">{modLabel} K 로 언제든 열기</span>
        </div>
      </motion.div>
    </div>
  );
}
