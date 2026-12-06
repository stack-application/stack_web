import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, ChevronDown, PartyPopper, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router';
import { Collapse } from '@/components/ui/Collapse';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { Tooltip } from '@/components/ui/Tooltip';
import { BADGE_INFO, BADGE_LOOK } from '@/features/looks/catalog';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { daysLeft, eventPeriod, eventState, useEvents, type SiteEvent } from './api';

/** 이벤트 (/events): 진행 중 · 끝난 이벤트. 주소 #id 면 그 이벤트를 펼쳐 둠 */
export function EventsPage() {
  usePageTitle('이벤트');
  const events = useEvents();
  const { hash } = useLocation();
  const list = events.data ?? [];
  const live = list.filter((e) => eventState(e) !== 'ended');
  const ended = list.filter((e) => eventState(e) === 'ended');
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-16 lg:px-10 lg:pt-8">
      <h1 className="text-2xl font-semibold tracking-tight">이벤트</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">Stack 에서 열리는 이벤트와 혜택을 모아 봐요.</p>
      <Swap id={events.isPending ? 'loading' : 'ready'}>
        {events.isPending ? (
          <div className="grid place-items-center py-20">
            <Spinner className="size-6 text-text-subtle" />
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-8">
            <section>
              <h2 className="mb-3 text-[13px] font-medium text-text-subtle">진행 중</h2>
              {live.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border-strong px-5 py-10 text-center text-sm text-text-muted">
                  지금 열린 이벤트가 없어요.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {live.map((e, i) => (
                    <EventCard key={e.id} e={e} index={i} defaultOpen={hash === `#${e.id}` || live.length === 1} />
                  ))}
                </ul>
              )}
            </section>
            {ended.length > 0 && (
              <section>
                <h2 className="mb-3 text-[13px] font-medium text-text-subtle">끝난 이벤트</h2>
                <ul className="flex flex-col gap-3">
                  {ended.map((e, i) => (
                    <EventCard key={e.id} e={e} index={i} defaultOpen={hash === `#${e.id}`} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Swap>
    </div>
  );
}

function EventCard({ e, index, defaultOpen }: { e: SiteEvent; index: number; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const state = eventState(e);
  const left = daysLeft(e);
  const badge = e.badgeId ? BADGE_LOOK[e.badgeId] : undefined;
  const BadgeIcon = badge?.icon;
  return (
    <motion.li
      id={e.id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring.smooth, delay: index * 0.04 }}
      className={cn('overflow-hidden rounded-2xl border bg-surface', state === 'ended' ? 'border-border opacity-70' : 'border-border-strong')}
    >
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-4 p-5 text-left">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          {BadgeIcon ? <BadgeIcon className="size-9" /> : <PartyPopper className="size-6" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <StateChip state={state} left={left} />
            <span className="flex items-center gap-1 text-[12px] text-text-subtle">
              <CalendarDays className="size-3.5" />
              {eventPeriod(e)}
            </span>
          </span>
          <span className="mt-1.5 block text-[16px] font-semibold">{e.title}</span>
          {e.summary && <span className="mt-0.5 block text-[14px] text-text-muted">{e.summary}</span>}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring.snappy} className="mt-1 grid shrink-0 text-text-subtle">
          <ChevronDown className="size-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
            <div className="border-t border-border px-5 py-4">
              {e.body.split('\n').map((line, i) => (
                <p key={i} className="text-[14px] leading-relaxed text-text not-first:mt-2">
                  {line}
                </p>
              ))}
              {BadgeIcon && e.badgeId && (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-bg px-3.5 py-3">
                  <BadgeIcon className="size-9" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold">{BADGE_INFO[e.badgeId]?.name}</p>
                    <p className="text-[12px] text-text-subtle">{BADGE_INFO[e.badgeId]?.description}</p>
                  </div>
                </div>
              )}
              {e.id === 'shop-open' && (
                <Link
                  to="/shop"
                  className="mt-4 inline-flex rounded-xl bg-accent px-4 py-2 text-[14px] font-medium text-on-accent transition-colors hover:bg-accent-hover"
                >
                  상점 가기
                </Link>
              )}
            </div>
          </Collapse>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function StateChip({ state, left }: { state: ReturnType<typeof eventState>; left: number | null }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
        state === 'live' ? 'bg-accent text-on-accent' : state === 'soon' ? 'bg-surface-2 text-text-muted' : 'bg-surface-2 text-text-subtle',
      )}
    >
      {state === 'live' ? (left !== null ? (left <= 1 ? '오늘 끝나요' : `D-${left}`) : '진행 중') : state === 'soon' ? '곧 시작' : '끝남'}
    </span>
  );
}

// ── 피드 위 진행 중 이벤트 띠 (닫으면 이 기기에서 그 이벤트는 다시 안 보임) ──
const HIDE_KEY = 'stack:events-hidden';
const listeners = new Set<() => void>();
const readHidden = () => localStorage.getItem(HIDE_KEY) ?? '';
function hideEvent(id: string) {
  const set = new Set(readHidden().split(',').filter(Boolean));
  set.add(id);
  localStorage.setItem(HIDE_KEY, [...set].join(','));
  listeners.forEach((l) => l());
}

export function EventStrip({ className }: { className?: string }) {
  const events = useEvents().data ?? [];
  const hidden = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readHidden,
    () => '',
  );
  const shown = events.filter((e) => eventState(e) === 'live' && !hidden.split(',').includes(e.id));
  return (
    <div className={className}>
      <AnimatePresence initial={false}>
        {shown.map((e) => {
          const badge = e.badgeId ? BADGE_LOOK[e.badgeId] : undefined;
          const Icon = badge?.icon;
          const left = daysLeft(e);
          return (
            <Collapse
              key={e.id}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={spring.smooth}
            >
              <div className="pb-2.5">
                <div className="flex items-center gap-3 rounded-2xl border border-border-strong bg-surface py-2.5 pr-2 pl-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    {Icon ? <Icon className="size-7" /> : <PartyPopper className="size-[18px]" />}
                  </span>
                  <Link to={`/events#${e.id}`} className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[14px] font-semibold">{e.title}</span>
                      {left !== null && <span className="shrink-0 rounded-full bg-accent px-1.5 text-[10.5px] font-semibold text-on-accent">D-{left}</span>}
                    </span>
                    <span className="block truncate text-[12.5px] text-text-muted">{e.summary}</span>
                  </Link>
                  <Tooltip label="닫기" side="top">
                    <button
                      type="button"
                      aria-label={`${e.title} 안내 닫기`}
                      onClick={() => hideEvent(e.id)}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                    >
                      <X className="size-4" />
                    </button>
                  </Tooltip>
                </div>
              </div>
            </Collapse>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
