import { motion } from 'motion/react';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Swap } from '@/components/ui/Swap';
import { isEmojiIcon, NamedIcon } from './NamedIcon';

/** 자주 쓰는 것 (검색어가 없을 때 맨 위) */
const SUGGESTED = [
  'list',
  'megaphone',
  'bell',
  'pin',
  'message-square',
  'messages-square',
  'circle-help',
  'lightbulb',
  'image',
  'camera',
  'video',
  'music',
  'gamepad-2',
  'book-open',
  'graduation-cap',
  'code',
  'shopping-bag',
  'calendar',
  'trophy',
  'coffee',
  'heart',
  'star',
  'smile',
  'users',
  'newspaper',
  'folder',
  'link',
  'palette',
  'plane',
  'dumbbell',
  'utensils',
  'cat',
  'flag',
  'sparkles',
  'house',
  'crown',
  'rocket',
  'gift',
  'flame',
  'globe',
];

/** 한글로도 찾을 수 있게 (아이콘 이름은 영어) */
const KO: [string[], string[]][] = [
  [
    ['공지', '알림', '소식'],
    ['megaphone', 'bell', 'pin', 'newspaper', 'siren'],
  ],
  [
    ['자유', '잡담', '대화', '채팅', '수다'],
    ['message-square', 'messages-square', 'message-circle', 'coffee', 'smile'],
  ],
  [
    ['질문', '문의', '도움', '도와'],
    ['circle-help', 'life-buoy', 'message-circle-question', 'hand'],
  ],
  [
    ['사진', '이미지', '갤러리', '그림'],
    ['image', 'images', 'camera', 'palette', 'brush'],
  ],
  [
    ['영상', '동영상', '방송', '영화'],
    ['video', 'film', 'clapperboard', 'tv', 'mic'],
  ],
  [
    ['음악', '노래'],
    ['music', 'headphones', 'mic', 'radio'],
  ],
  [
    ['게임', '놀이'],
    ['gamepad-2', 'joystick', 'dice-5', 'puzzle', 'swords'],
  ],
  [
    ['책', '독서', '문서', '자료', '파일'],
    ['book-open', 'book', 'library', 'file-text', 'folder', 'paperclip'],
  ],
  [
    ['공부', '학습', '강의', '학교'],
    ['graduation-cap', 'notebook-pen', 'pencil', 'school'],
  ],
  [
    ['개발', '코드', '코딩', '프로그래밍'],
    ['code', 'terminal', 'bug', 'cpu', 'git-branch'],
  ],
  [
    ['쇼핑', '장터', '거래', '판매', '구매', '중고'],
    ['shopping-bag', 'shopping-cart', 'store', 'tag', 'handshake'],
  ],
  [
    ['일정', '달력', '행사', '이벤트', '모임'],
    ['calendar', 'calendar-days', 'party-popper', 'ticket', 'clock'],
  ],
  [
    ['아이디어', '건의', '제안'],
    ['lightbulb', 'sparkles', 'inbox', 'send'],
  ],
  [
    ['순위', '대회', '상', '랭킹'],
    ['trophy', 'medal', 'award', 'crown', 'chart-bar'],
  ],
  [
    ['음식', '맛집', '요리', '카페', '커피'],
    ['utensils', 'coffee', 'pizza', 'cake', 'chef-hat'],
  ],
  [
    ['여행', '지도', '장소'],
    ['plane', 'map', 'compass', 'luggage', 'map-pin', 'globe'],
  ],
  [
    ['운동', '스포츠', '헬스'],
    ['dumbbell', 'bike', 'volleyball', 'trophy', 'activity'],
  ],
  [
    ['사랑', '좋아요', '후기', '리뷰'],
    ['heart', 'thumbs-up', 'star', 'message-square-quote'],
  ],
  [
    ['멤버', '사람', '회원', '인사', '가입'],
    ['users', 'user', 'hand', 'smile', 'user-plus'],
  ],
  [
    ['동물', '고양이', '강아지', '반려'],
    ['cat', 'dog', 'paw-print', 'bird', 'fish'],
  ],
  [
    ['자연', '꽃', '날씨'],
    ['flower', 'leaf', 'tree-pine', 'sun', 'cloud'],
  ],
  [
    ['돈', '경제', '투자'],
    ['wallet', 'piggy-bank', 'coins', 'chart-line'],
  ],
  [
    ['보안', '비밀', '운영', '관리'],
    ['shield', 'lock', 'settings', 'crown', 'briefcase'],
  ],
  [
    ['신고', '경고'],
    ['flag', 'siren', 'triangle-alert', 'ban'],
  ],
  [
    ['유머', '웃긴', '짤'],
    ['laugh', 'smile', 'sticker', 'image'],
  ],
  [
    ['투표', '설문'],
    ['vote', 'chart-bar', 'list-checks'],
  ],
  [
    ['링크', '홍보'],
    ['link', 'megaphone', 'share-2', 'rocket'],
  ],
  [
    ['집', '홈', '메인'],
    ['house', 'layout-dashboard'],
  ],
];

type Entry = { name: string; words: string };
let listPromise: Promise<Entry[]> | null = null;
const loadList = () =>
  (listPromise ??= import('./lucideNames.json').then((m) =>
    (m.default as (string | string[])[]).map((x) => {
      const names = Array.isArray(x) ? x : [x];
      return { name: names[0]!, words: names.join(' ') };
    }),
  ));

const PAGE = 120;

/** 아이콘 고르기 버튼 + 찾기 창 (모든 아이콘 · 이모지) */
export function IconPicker({ value, onChange, label = '아이콘' }: { value: string; onChange: (name: string) => void; label?: string }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-9 w-full items-center gap-2.5 rounded-lg border bg-bg px-2.5 text-left text-[13px] transition-colors',
          open ? 'border-accent' : 'border-border-strong hover:border-text-subtle',
        )}
      >
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 text-text">
          <NamedIcon name={value} className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-text-muted">{value}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring.snappy} className="grid place-items-center text-text-subtle">
          <ChevronDown className="size-4" />
        </motion.span>
      </button>
      <Popover open={open} anchor={anchor} onClose={() => setOpen(false)} label={`${label} 고르기`} width={332} className="p-2">
        <IconFinder
          value={value}
          onPick={(n) => {
            onChange(n);
            setOpen(false);
            anchor.current?.focus();
          }}
        />
      </Popover>
    </>
  );
}

/**
 * 아이콘 · 이모지 찾기 (탭으로 바꿈). 값은 아이콘 이름 또는 이모지 그대로 — NamedIcon 이 둘 다 그림
 */
export function IconFinder({ value, onPick }: { value: string; onPick: (name: string) => void }) {
  const [tab, setTab] = useState<'icon' | 'emoji'>(isEmojiIcon(value) ? 'emoji' : 'icon');
  return (
    <div className="flex flex-col gap-2">
      <SegmentedControl
        label="아이콘 종류"
        value={tab}
        onChange={setTab}
        segments={[
          { value: 'icon', label: '아이콘' },
          { value: 'emoji', label: '이모지' },
        ]}
        className="w-full"
      />
      <Swap id={tab}>{tab === 'icon' ? <Finder value={value} onPick={onPick} /> : <EmojiFinder value={value} onPick={onPick} />}</Swap>
    </div>
  );
}

function Finder({ value, onPick }: { value: string; onPick: (name: string) => void }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Entry[] | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const scroller = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void loadList().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
  }, []);

  const query = q.trim().toLowerCase();
  const results = useMemo(() => {
    if (!list) return [];
    // 별칭 → 정식 이름 (같은 아이콘이 두 번 나오지 않게)
    const canon = new Map<string, string>();
    for (const e of list) for (const w of e.words.split(' ')) canon.set(w, e.name);
    const toCanon = (names: string[]) => names.map((n) => canon.get(n)).filter((n): n is string => !!n);
    if (!query) return [...new Set([...toCanon(SUGGESTED), ...list.map((e) => e.name)])];
    const ko = toCanon(KO.filter(([words]) => words.some((w) => w.includes(query) || query.includes(w))).flatMap(([, names]) => names));
    const en = query.replace(/\s+/g, '-');
    const byName = list.filter((e) => e.words.includes(en));
    // 이름이 검색어로 시작하는 것 먼저
    byName.sort((a, b) => Number(!a.name.startsWith(en)) - Number(!b.name.startsWith(en)));
    return [...new Set([...ko, ...byName.map((e) => e.name)])];
  }, [list, query]);

  // 검색어가 바뀌면 처음부터
  useEffect(() => {
    setLimit(PAGE);
    scroller.current?.scrollTo({ top: 0 });
  }, [query]);

  // 끝에 가까워지면 더 보여 주기
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setLimit((n) => n + PAGE), { root: scroller.current, rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [results.length, limit]);

  const shown = results.slice(0, limit);

  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-bg px-2.5 focus-within:border-accent">
        <Search className="size-4 shrink-0 text-text-subtle" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="찾기 (예: 공지, 게임, music)"
          aria-label="아이콘 찾기"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-subtle"
        />
        {q && (
          <button
            type="button"
            aria-label="지우기"
            onClick={() => setQ('')}
            className="grid size-5 place-items-center rounded text-text-subtle hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        )}
      </label>
      <div className="flex items-center justify-between px-1 text-[11px] text-text-subtle">
        <span>{query ? '찾은 아이콘' : '자주 쓰는 것 · 모든 아이콘'}</span>
        <span className="tabular-nums">{list ? `${results.length.toLocaleString()}개` : ''}</span>
      </div>
      <ScrollArea ref={scroller} outerClassName="-mx-1 h-[264px]" className="px-1">
        {!list ? (
          <div className="grid h-full place-items-center text-[12px] text-text-subtle">불러오는 중…</div>
        ) : results.length === 0 ? (
          <div className="grid h-full place-items-center px-6 text-center text-[12px] text-text-subtle">
            찾는 아이콘이 없어요. 영어 이름으로도 찾아 보세요 (예: home, chat).
          </div>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {shown.map((n) => {
              const on = n === value;
              return (
                <Tooltip key={n} label={n} side="top" className="grid">
                  <button
                    type="button"
                    aria-label={n}
                    aria-pressed={on}
                    onClick={() => onPick(n)}
                    className={cn(
                      'grid aspect-square w-full place-items-center rounded-lg transition-colors',
                      on ? 'bg-accent-soft text-accent ring-1 ring-accent/40 ring-inset' : 'text-text-muted hover:bg-surface-2 hover:text-text',
                    )}
                  >
                    <NamedIcon name={n} className="size-[18px]" />
                  </button>
                </Tooltip>
              );
            })}
          </div>
        )}
        {list && shown.length < results.length && <div ref={more} className="h-6" />}
      </ScrollArea>
    </div>
  );
}

// ── 이모지 ────────────────────────────────────────────────────────────────
/** [이모지, 이름, 검색어, 묶음] — scripts/gen-icon-list.mjs 가 public/icons/emoji-ko.json 에 만들어 둠 */
type Emoji = [string, string, string, number];
let emojiPromise: Promise<Emoji[]> | null = null;
const loadEmoji = () =>
  (emojiPromise ??= fetch(`${import.meta.env.BASE_URL}icons/emoji-ko.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Emoji[]>) : []))
    .catch(() => {
      emojiPromise = null;
      return [];
    }));

/** 묶음 (대표 이모지 · 이름) */
const GROUPS: [number, string, string][] = [
  [0, '😀', '표정'],
  [1, '👋', '사람'],
  [3, '🐶', '동물 · 자연'],
  [4, '🍰', '음식'],
  [5, '✈️', '여행 · 장소'],
  [6, '⚽', '활동'],
  [7, '💡', '물건'],
  [8, '❤️', '기호'],
  [9, '🏳️', '깃발'],
];

/** 이모지 찾기 · 고르기 (아이콘 고르기 · 반응 달기에서 같이 씀) */
export function EmojiFinder({ value, onPick, autoFocus = true }: { value?: string | string[]; onPick: (emoji: string) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState(0);
  const [list, setList] = useState<Emoji[] | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const scroller = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void loadEmoji().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
  }, []);

  const query = q.trim().toLowerCase();
  const results = useMemo(() => {
    if (!list) return [];
    if (!query) return list.filter((e) => e[3] === group);
    return list.filter((e) => e[1].includes(query) || e[2].includes(query) || e[0] === query);
  }, [list, query, group]);

  useEffect(() => {
    setLimit(PAGE);
    scroller.current?.scrollTo({ top: 0 });
  }, [query, group]);

  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setLimit((n) => n + PAGE), { root: scroller.current, rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [results.length, limit]);

  const shown = results.slice(0, limit);

  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-bg px-2.5 focus-within:border-accent">
        <Search className="size-4 shrink-0 text-text-subtle" />
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="찾기 (예: 케이크, 하트, 고양이)"
          aria-label="이모지 찾기"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-subtle"
        />
        {q && (
          <button
            type="button"
            aria-label="지우기"
            onClick={() => setQ('')}
            className="grid size-5 place-items-center rounded text-text-subtle hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        )}
      </label>
      {/* 묶음 (찾는 중에는 흐리게) */}
      <div role="tablist" aria-label="이모지 묶음" className={cn('flex justify-between transition-opacity', query && 'opacity-40')}>
        {GROUPS.map(([g, e, label]) => (
          <Tooltip key={g} label={label} side="top">
            <button
              type="button"
              role="tab"
              aria-label={label}
              aria-selected={!query && group === g}
              onClick={() => {
                setQ('');
                setGroup(g);
              }}
              className="relative grid size-8 place-items-center rounded-lg text-[17px] transition-colors hover:bg-surface-2"
            >
              {!query && group === g && <motion.span layoutId="emoji-group" className="absolute inset-0 z-0 rounded-lg bg-surface-2" transition={spring.snappy} />}
              <span className="relative z-[1]">{e}</span>
            </button>
          </Tooltip>
        ))}
      </div>
      <ScrollArea ref={scroller} outerClassName="-mx-1 h-[232px]" className="px-1">
        {!list ? (
          <div className="grid h-full place-items-center text-[12px] text-text-subtle">불러오는 중…</div>
        ) : results.length === 0 ? (
          <div className="grid h-full place-items-center px-6 text-center text-[12px] text-text-subtle">찾는 이모지가 없어요.</div>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {shown.map(([e, label]) => {
              const on = Array.isArray(value) ? value.includes(e) : e === value;
              return (
                <button
                  key={e}
                  type="button"
                  aria-label={label}
                  aria-pressed={on}
                  onClick={() => onPick(e)}
                  className={cn(
                    'grid aspect-square w-full place-items-center rounded-lg text-[22px] leading-none transition-colors',
                    on ? 'bg-accent-soft ring-1 ring-accent/40 ring-inset' : 'hover:bg-surface-2',
                  )}
                >
                  {e}
                </button>
              );
            })}
          </div>
        )}
        {list && shown.length < results.length && <div ref={more} className="h-6" />}
      </ScrollArea>
    </div>
  );
}
