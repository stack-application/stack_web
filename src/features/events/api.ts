import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/** 사이트 이벤트 (site_events): 기간 · 내용 · (기간 안 가입자에게 주는) 배지 */
export interface SiteEvent {
  id: string;
  title: string;
  summary: string;
  body: string;
  startsAt: string;
  endsAt: string | null;
  badgeId: string | null;
}

export type EventState = 'live' | 'soon' | 'ended';
export const eventState = (e: SiteEvent, now = Date.now()): EventState =>
  now < new Date(e.startsAt).getTime() ? 'soon' : e.endsAt && now >= new Date(e.endsAt).getTime() ? 'ended' : 'live';

/** 남은 날 (끝 시간이 있고 진행 중일 때) */
export const daysLeft = (e: SiteEvent, now = Date.now()) => (e.endsAt ? Math.max(0, Math.ceil((new Date(e.endsAt).getTime() - now) / 86_400_000)) : null);

export function useEvents() {
  return useQuery({
    queryKey: ['site-events'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<SiteEvent[]> => {
      const { data, error } = await supabase
        .from('site_events')
        .select('id, title, summary, body, starts_at, ends_at, badge_id')
        .order('sort')
        .returns<{ id: string; title: string; summary: string; body: string; starts_at: string; ends_at: string | null; badge_id: string | null }[]>();
      if (error) throw new Error('이벤트를 불러오지 못했어요.');
      return data.map((r) => ({ id: r.id, title: r.title, summary: r.summary, body: r.body, startsAt: r.starts_at, endsAt: r.ends_at, badgeId: r.badge_id }));
    },
  });
}

/** 기간 표시: "2026. 12. 6. ~ 2027. 1. 6." (끝 시간은 그 전날까지로) */
export function eventPeriod(e: SiteEvent) {
  const f = (d: Date) => d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' });
  const start = f(new Date(e.startsAt));
  if (!e.endsAt) return `${start} 부터`;
  return `${start} ~ ${f(new Date(new Date(e.endsAt).getTime() - 1))}`;
}
