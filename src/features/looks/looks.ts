import { useQuery, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/**
 * 이름 · 사진 옆 꾸미기 (상점 테두리 · 닉네임 효과 · 칭호 + 기념 배지).
 * 한 화면에 나온 사람들을 한 번에 불러옴 (looks_of) — 사람마다 ['looks', id] 로 기억
 */
export interface Looks {
  frame: string | null;
  effect: string | null;
  /** 칭호 디자인 (상점 물건 id) */
  title: string | null;
  /** 칭호 글자 (직접 정함) */
  titleText: string | null;
  badges: string[];
}

export const EMPTY_LOOKS: Looks = { frame: null, effect: null, title: null, titleText: null, badges: [] };
export const looksKey = (id: string) => ['looks', id] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let queue = new Map<string, ((l: Looks) => void)[]>();
function load(id: string) {
  return new Promise<Looks>((resolve) => {
    const first = queue.size === 0;
    queue.set(id, [...(queue.get(id) ?? []), resolve]);
    if (!first) return;
    setTimeout(async () => {
      const batch = queue;
      queue = new Map();
      const ids = [...batch.keys()];
      const found = new Map<string, Looks>();
      // 200명씩
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase.rpc('looks_of', { p_ids: ids.slice(i, i + 200) });
        for (const r of (data ?? []) as {
          id: string;
          frame: string | null;
          effect: string | null;
          title: string | null;
          title_text: string | null;
          badges: string[];
        }[])
          found.set(r.id, { frame: r.frame, effect: r.effect, title: r.title, titleText: r.title_text, badges: r.badges ?? [] });
      }
      for (const [k, fns] of batch) fns.forEach((f) => f(found.get(k) ?? EMPTY_LOOKS));
    }, 0);
  });
}

/** 이 사람의 꾸미기 (id 가 없으면 없음) */
export function useLooks(userId: string | null | undefined) {
  const ok = !!userId && UUID_RE.test(userId);
  const q = useQuery({ queryKey: looksKey(userId ?? ''), queryFn: () => load(userId!), enabled: ok, staleTime: 5 * 60_000 });
  return q.data ?? EMPTY_LOOKS;
}

/** 내 꾸미기를 바꾼 뒤 곧바로 모든 화면에 */
export const refreshLooks = (qc: QueryClient, userId: string) => qc.invalidateQueries({ queryKey: looksKey(userId) });
