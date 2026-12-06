import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { refreshLooks } from '@/features/looks/looks';
import { supabase } from '@/lib/supabase';

/**
 * 포인트 · 상점 (Stack 전체). 서버 이름은 wallets · block_ledger 지만 화면에서는 모두 '포인트'.
 * 모으기는 서버가 줌 (출석 · 글 · 댓글 · 좋아요 받기), 쓰기는 buy_shop_item 으로만
 */
export type ItemKind = 'frame' | 'effect' | 'title';
export interface ShopItem {
  id: string;
  kind: ItemKind;
  name: string;
  description: string;
  price: number;
}
export interface Wallet {
  balance: number;
  earned: number;
  streak: number;
  lastCheckIn: string | null;
}
export type LedgerReason = 'welcome' | 'attendance' | 'streak' | 'post' | 'comment' | 'like' | 'purchase' | 'reclaim' | 'event';
export interface LedgerEntry {
  id: number;
  amount: number;
  reason: LedgerReason;
  item: string | null;
  /** 내역 문구 (이벤트 이름 등) */
  note: string | null;
  createdAt: string;
}

const MESSAGES: Record<string, string> = {
  not_enough_blocks: '포인트가 모자라요.',
  already_owned: '이미 가지고 있어요.',
  item_not_found: '지금은 살 수 없는 물건이에요.',
  item_not_owned: '가지고 있지 않은 물건이에요.',
  invalid_title: '칭호는 12자까지 쓸 수 있어요.',
  badge_not_found: '받은 배지가 아니에요.',
  forbidden: '지금은 할 수 없어요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

export const walletKey = (uid: string | null) => ['wallet', uid] as const;

export function useWallet() {
  const uid = useUserId();
  return useQuery({
    queryKey: walletKey(uid),
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async (): Promise<Wallet> => {
      const { data, error } = await supabase
        .from('wallets')
        .select('balance, earned, streak, last_check_in')
        .eq('user_id', uid!)
        .maybeSingle<{ balance: number; earned: number; streak: number; last_check_in: string | null }>();
      if (error) throw new Error('포인트를 불러오지 못했어요.');
      return { balance: data?.balance ?? 0, earned: data?.earned ?? 0, streak: data?.streak ?? 0, lastCheckIn: data?.last_check_in ?? null };
    },
  });
}

export function useLedger(enabled = true) {
  const uid = useUserId();
  return useQuery({
    queryKey: ['wallet', uid, 'ledger'],
    enabled: !!uid && enabled,
    staleTime: 15_000,
    queryFn: async (): Promise<LedgerEntry[]> => {
      const { data, error } = await supabase
        .from('block_ledger')
        .select('id, amount, reason, item, note, created_at')
        .eq('user_id', uid!)
        .order('created_at', { ascending: false })
        .limit(100)
        .returns<{ id: number; amount: number; reason: LedgerReason; item: string | null; note: string | null; created_at: string }[]>();
      if (error) throw new Error('포인트 내역을 불러오지 못했어요.');
      return data.map((r) => ({ id: r.id, amount: r.amount, reason: r.reason, item: r.item, note: r.note, createdAt: r.created_at }));
    },
  });
}

export function useShopItems() {
  return useQuery({
    queryKey: ['shop-items'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ShopItem[]> => {
      const { data, error } = await supabase
        .from('shop_items')
        .select('id, kind, name, description, price')
        .eq('active', true)
        .order('sort')
        .returns<ShopItem[]>();
      if (error) throw new Error('상점을 불러오지 못했어요.');
      return data;
    },
  });
}

/** 내가 가진 물건 · 지금 착용한 것 (물건 id) */
export function useMyItems() {
  const uid = useUserId();
  return useQuery({
    queryKey: ['my-items', uid],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const [owned, looks] = await Promise.all([
        supabase.from('user_items').select('item_id').eq('user_id', uid!).returns<{ item_id: string }[]>(),
        supabase
          .from('user_looks')
          .select('frame, effect, title, title_text')
          .eq('user_id', uid!)
          .maybeSingle<Record<ItemKind, string | null> & { title_text: string | null }>(),
      ]);
      if (owned.error || looks.error) throw new Error('내 물건을 불러오지 못했어요.');
      return {
        owned: new Set(owned.data.map((r) => r.item_id)),
        equipped: { frame: looks.data?.frame ?? null, effect: looks.data?.effect ?? null, title: looks.data?.title ?? null } as Record<ItemKind, string | null>,
        titleText: looks.data?.title_text ?? null,
      };
    },
  });
}

export interface MyBadge {
  id: string;
  hidden: boolean;
  awardedAt: string;
}

/** 내가 받은 배지 (숨긴 것 포함) */
export function useMyBadges() {
  const uid = useUserId();
  return useQuery({
    queryKey: ['my-badges', uid],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async (): Promise<MyBadge[]> => {
      const { data, error } = await supabase
        .from('user_badges')
        .select('badge_id, hidden, awarded_at')
        .eq('user_id', uid!)
        .order('awarded_at')
        .returns<{ badge_id: string; hidden: boolean; awarded_at: string }[]>();
      if (error) throw new Error('배지를 불러오지 못했어요.');
      return data.map((r) => ({ id: r.badge_id, hidden: r.hidden, awardedAt: r.awarded_at }));
    },
  });
}

/** 이름 옆에 보이기 · 숨기기 */
export async function setBadgeHidden(id: string, hidden: boolean) {
  const { error } = await supabase.rpc('set_badge_hidden', { p_badge: id, p_hidden: hidden });
  if (error) throw friendly(error);
}

/** 사고 바로 착용 → 남은 포인트 */
export async function buyItem(id: string) {
  const { data, error } = await supabase.rpc('buy_shop_item', { p_item: id });
  if (error) throw friendly(error);
  return data as number;
}

/** 칭호 글자 정하기 (빈 글자면 지움) */
export async function setTitleText(text: string) {
  const { error } = await supabase.rpc('set_title_text', { p_text: text });
  if (error) throw friendly(error);
}

export async function equipItem(kind: ItemKind, id: string | null) {
  const { error } = await supabase.rpc('equip_shop_item', { p_kind: kind, p_item: id });
  if (error) throw friendly(error);
}

/** 사거나 바꾼 뒤: 포인트 · 내 물건 · 모든 화면의 내 꾸미기 */
export function useShopRefresh() {
  const qc = useQueryClient();
  const uid = useUserId();
  return async () => {
    if (!uid) return;
    await Promise.all([qc.invalidateQueries({ queryKey: ['wallet', uid] }), qc.invalidateQueries({ queryKey: ['my-items', uid] }), refreshLooks(qc, uid)]);
  };
}

const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/** 앱에서 한 번: 오늘 처음 열면 출석 포인트 (동의를 마친 계정만, 이 기기에서 오늘 이미 했으면 묻지 않음) */
export function useDailyCheckIn() {
  const uid = useUserId();
  const me = useMe().data;
  const qc = useQueryClient();
  const ready = !!uid && !!me?.agreedAt && !me.deletionScheduledFor;
  useEffect(() => {
    if (!ready || !uid) return;
    const key = `stack:check-in:${uid}`;
    if (localStorage.getItem(key) === today()) return;
    let alive = true;
    void (async () => {
      const { data, error } = await supabase.rpc('check_in');
      if (error || !alive) return;
      localStorage.setItem(key, today());
      const r = data as { granted: number; bonus: number; streak: number; balance: number } | null;
      if (!r || r.granted <= 0) return;
      toast(r.bonus > 0 ? `출석 ${r.streak}일 연속! +${r.granted + r.bonus} 포인트` : `오늘 출석 +${r.granted} 포인트`, 'success');
      void qc.invalidateQueries({ queryKey: ['wallet', uid] });
    })();
    return () => {
      alive = false;
    };
  }, [ready, uid, qc]);
}

export const REASON_LABEL: Record<LedgerReason, string> = {
  welcome: '시작 포인트',
  attendance: '출석',
  streak: '7일 연속 출석',
  post: '글 쓰기',
  comment: '댓글 쓰기',
  like: '좋아요 받기',
  purchase: '상점',
  reclaim: '지워지거나 가려진 글 · 댓글',
  event: '이벤트',
};
