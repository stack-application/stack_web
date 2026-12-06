import { AnimatePresence, motion } from 'motion/react';
import { Award, Check, ChevronDown, Sticker, Flame, History, PencilLine, Sparkles, Tag, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Collapse } from '@/components/ui/Collapse';
import { Tooltip } from '@/components/ui/Tooltip';
import { Dialog } from '@/components/ui/Dialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { UserAvatar } from '@/components/UserAvatar';
import { useUserId } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { ANIMATED_EFFECTS, ANIMATED_TITLES, EFFECT_CLASS } from '@/features/looks/catalog';
import { ANIMATED_DECOS } from '@/features/looks/decos';
import { PointCoin3D } from '@/features/looks/icons3d';
import { pauseOffscreen } from '@/features/looks/offscreen';
import { useLooks } from '@/features/looks/looks';
import { BadgeRow, TitleChip } from '@/features/looks/NameTag';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import {
  buyItem,
  equipItem,
  REASON_LABEL,
  setBadgeHidden,
  setTitleText,
  useMyBadges,
  type MyBadge,
  useLedger,
  useMyItems,
  useShopItems,
  useShopRefresh,
  useWallet,
  type ItemKind,
  type ShopItem,
} from './api';
import { PurchaseCelebration } from './Celebration';
import { SaveBar } from '@/features/stacks/settings/SaveBar';
import { BADGE_INFO, BADGE_LOOK } from '@/features/looks/catalog';
import { refreshLooks } from '@/features/looks/looks';
import { Switch } from '@/features/widgets/inspector/fields';
import { useQueryClient } from '@tanstack/react-query';
import { TIER_LOOK, tierOf } from './tiers';

type Tab = ItemKind | 'badges' | 'history';
const TABS: { value: Tab; label: string; icon: LucideIcon }[] = [
  { value: 'frame', label: '사진 꾸미기', icon: Sticker },
  { value: 'effect', label: '닉네임 효과', icon: Sparkles },
  { value: 'title', label: '칭호', icon: Tag },
  { value: 'badges', label: '배지', icon: Award },
  { value: 'history', label: '내역', icon: History },
];
const KIND_NAME: Record<ItemKind, string> = { frame: '사진 꾸미기', effect: '닉네임 효과', title: '칭호' };
const won = (n: number) => n.toLocaleString('ko-KR');

/**
 * 상점 (/shop): 포인트로 사진 꾸미기 · 닉네임 효과 · 칭호를 사고 고름.
 * - 가진 물건: 누르면 '선택됨' → 위 무대에 미리 보이고, 아래 저장 막대에서 저장해야 착용 (배지 보이기도 같은 막대)
 * - 안 가진 물건: 누르면 미리보기 창 (내 모습에 입혀 보고 그 자리에서 사기)
 */
export function ShopPage() {
  usePageTitle('상점');
  const uid = useUserId();
  const me = useMe().data;
  const wallet = useWallet().data;
  const items = useShopItems();
  const mine = useMyItems().data;
  const looks = useLooks(me?.id);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const refresh = useShopRefresh();
  const [tab, setTab] = useState<Tab>('frame');
  // 고른 것 (저장 전): 종류마다 물건 id · null = 벗기
  const [draft, setDraft] = useState<Partial<Record<ItemKind, string | null>>>({});
  const [previewing, setPreviewing] = useState<ShopItem | null>(null);
  const [titling, setTitling] = useState<{ item: ShopItem; mode: 'buy' | 'text'; select?: boolean } | null>(null);
  const [won_, setWon] = useState<ShopItem | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const savedTitle = mine?.titleText ?? '';
  const all = items.data ?? [];
  const balance = wallet?.balance ?? 0;

  // 배지 보이기 (저장 전): id → 숨김
  const myBadges = useMyBadges().data ?? [];
  const [badgeDraft, setBadgeDraft] = useState<Record<string, boolean>>({});
  const badgeChanged = myBadges.filter((b) => b.id in badgeDraft && badgeDraft[b.id] !== b.hidden);
  const stageBadges = uid ? myBadges.filter((b) => !(badgeDraft[b.id] ?? b.hidden)).map((b) => b.id) : looks.badges;

  const equipped = (kind: ItemKind) => mine?.equipped[kind] ?? null;
  const pick = (kind: ItemKind) => (kind in draft ? (draft[kind] ?? null) : equipped(kind));
  const changedKinds = (['frame', 'effect', 'title'] as ItemKind[]).filter((k) => k in draft && (draft[k] ?? null) !== equipped(k));
  const dirty = changedKinds.length > 0 || badgeChanged.length > 0;
  const previewFrame = pick('frame');
  const previewEffect = pick('effect');
  const previewTitle = pick('title');
  const name = me?.displayName ?? '내 이름';

  /** 가진 물건 고르기 · 다시 누르면 빼기 (칭호는 글자가 없으면 먼저 글자) */
  const toggle = (it: ShopItem) => {
    const on = pick(it.kind) !== it.id;
    if (on && it.kind === 'title' && !savedTitle) return setTitling({ item: it, mode: 'text', select: true });
    setDraft((d) => ({ ...d, [it.kind]: on ? it.id : null }));
  };

  const saveAll = async () => {
    if (saving || !uid) return;
    setSaving(true);
    try {
      for (const k of changedKinds) await equipItem(k, draft[k] ?? null);
      for (const b of badgeChanged) await setBadgeHidden(b.id, badgeDraft[b.id]!);
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['my-badges', uid] }), refreshLooks(qc, uid)]);
      setDraft({});
      setBadgeDraft({});
      toast('저장했어요', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const buy = async (it: ShopItem) => {
    await buyItem(it.id);
    await refresh();
    // 바로 착용하지 않고 골라 둠 → 저장 막대로 저장해야 착용
    setDraft((d) => ({ ...d, [it.kind]: it.id }));
    setPreviewing(null);
    setWon(it);
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pt-6 pb-28 lg:px-10 lg:pt-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">상점</h1>
          <p className="mt-1.5 text-[15px] text-text-muted">모은 포인트로 나를 꾸며요. 이름이 나오는 곳마다 함께 보여요.</p>
        </div>
        {uid && (
          <motion.div
            layout
            className="flex shrink-0 items-center gap-2 rounded-full border border-border-strong bg-surface py-1.5 pr-4 pl-1.5"
            aria-label={`내 포인트 ${won(balance)}`}
          >
            <PointCoin3D className="size-7" />
            <AnimatedNumber value={balance} className="text-[17px] font-bold" />
          </motion.div>
        )}
      </div>

      {/* 무대: 내 모습 (고른 것이 있으면 저장 전 모습) */}
      <section className="mt-6 overflow-hidden rounded-3xl border border-border bg-surface">
        <div className="relative flex flex-col items-center gap-4 px-6 pt-8 pb-6 sm:flex-row sm:items-center sm:gap-6 sm:px-8">
          <motion.div layout transition={spring.smooth} className="grid size-28 shrink-0 place-items-center">
            <UserAvatar name={name} url={me?.avatarUrl ?? null} frame={previewFrame} className="size-24 text-[34px]" />
          </motion.div>
          {/* 저장 전 표시: 무대 오른쪽 위에 겹쳐 띄움 (나타나고 사라져도 아래 높이가 움직이지 않게) */}
          <AnimatePresence initial={false}>
            {dirty && (
              <motion.span
                key="draft"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={spring.snappy}
                className="absolute top-4 right-4 rounded-full bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent"
              >
                저장 전 미리 보기
              </motion.span>
            )}
          </AnimatePresence>
          <div className="flex min-w-0 flex-1 flex-col items-center sm:items-start">
            <div className="flex max-w-full min-w-0 items-center gap-2 text-[26px] leading-tight font-bold tracking-tight">
              <Swap id={previewEffect ?? 'none'} inline className="min-w-0">
                <span className={cn('block truncate', previewEffect && `name-fx ${EFFECT_CLASS[previewEffect]}`)}>{name}</span>
              </Swap>
              <BadgeRow ids={stageBadges} />
            </div>
            <div className="mt-2 flex min-h-8 items-center gap-2 text-[20px]">
              <TitleChip design={previewTitle} text={previewTitle ? savedTitle || '나만의 칭호' : null} />
              {!previewTitle && (
                <button
                  type="button"
                  onClick={() => (uid ? setTab('title') : navigate('/login'))}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 py-0.5 text-[13px] text-text-muted transition-colors hover:border-accent hover:text-accent"
                >
                  <Tag className="size-3.5" />
                  칭호 고르기
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 아래 줄: 출석 · 모으는 법 */}
        <div className="flex items-center gap-3 border-t border-border px-5 py-3 text-[13px]">
          {uid ? (
            <span className="flex items-center gap-1.5 text-text-muted">
              <Flame className="size-4 text-warning" />
              {/* 한 덩어리로 (flex 간격이 숫자와 '일' 사이에 끼지 않게) */}
              <span>
                출석 <b className="font-semibold text-text tabular-nums">{wallet?.streak ?? 0}일</b> 연속
              </span>
            </span>
          ) : (
            <Link to="/login" className="font-medium text-accent hover:underline">
              로그인하고 포인트 모으기
            </Link>
          )}
          <button
            type="button"
            aria-expanded={howOpen}
            onClick={() => setHowOpen((o) => !o)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            포인트 모으는 법
            <motion.span animate={{ rotate: howOpen ? 180 : 0 }} transition={spring.snappy} className="grid">
              <ChevronDown className="size-4" />
            </motion.span>
          </button>
        </div>
        <AnimatePresence initial={false}>
          {howOpen && (
            <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
              <ul className="grid gap-2 px-5 pb-5 text-[13px] sm:grid-cols-2">
                {[
                  ['매일 출석', '+10', '7일 연속마다 +30 더'],
                  ['글 쓰기', '+5', '하루 50까지'],
                  ['댓글 쓰기', '+1', '하루 30까지'],
                  ['내 글 좋아요 받기', '+2', '하루 100까지 · 누른 사람마다 한 번'],
                ].map(([what, amount, note]) => (
                  <li key={what} className="flex items-center gap-3 rounded-xl border border-border bg-bg px-3.5 py-2.5">
                    <PointCoin3D className="size-7" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-text">{what}</span>
                      <span className="text-[12px] text-text-subtle">{note}</span>
                    </span>
                    <span className="font-bold text-success tabular-nums">{amount}</span>
                  </li>
                ))}
                <li className="text-[12px] leading-relaxed text-text-subtle sm:col-span-2">
                  글 · 댓글은 멤버 5명 이상인 Stack 에서 쓴 것만 쳐요. 지우거나 가려진 글 · 댓글로 받은 포인트는 돌아가요.
                </li>
              </ul>
            </Collapse>
          )}
        </AnimatePresence>
      </section>

      <SegmentedControl
        className="mt-6"
        label="상점 메뉴"
        value={tab}
        onChange={setTab}
        segments={TABS.filter((t) => (t.value !== 'history' && t.value !== 'badges') || uid).map((t) => ({
          value: t.value,
          label: t.label,
          icon: <t.icon className="size-4" />,
        }))}
      />

      <div className="mt-4">
        <Swap id={tab}>
          {tab === 'history' ? (
            <Ledger names={new Map(all.map((i) => [i.id, i.name]))} />
          ) : tab === 'badges' ? (
            <BadgesPanel badges={myBadges} draft={badgeDraft} onChange={(id, hidden) => setBadgeDraft((d) => ({ ...d, [id]: hidden }))} />
          ) : items.isPending ? (
            <div className="grid place-items-center py-16">
              <Spinner className="size-6 text-text-subtle" />
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {all
                .filter((i) => i.kind === tab)
                .map((it, i) => {
                  const owned = !!mine?.owned.has(it.id);
                  const worn = equipped(it.kind) === it.id;
                  const picked = owned && pick(it.kind) === it.id;
                  const tier = TIER_LOOK[tierOf(it.price)];
                  const state = !uid ? 'guest' : !owned ? 'buy' : picked ? (worn ? 'worn' : 'picked') : 'owned';
                  return (
                    <motion.li
                      key={it.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ y: -3 }}
                      transition={{ ...spring.smooth, delay: Math.min(i, 8) * 0.03 }}
                      className={cn(
                        'relative flex flex-col overflow-hidden rounded-2xl border bg-surface transition-[border-color,box-shadow] duration-200',
                        picked ? 'border-accent shadow-[0_0_0_1px_var(--c-accent)]' : tier.ring,
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => (!uid ? navigate('/login') : owned ? toggle(it) : setPreviewing(it))}
                        aria-pressed={owned ? picked : undefined}
                        aria-label={owned ? `${it.name} ${picked ? '빼기' : '고르기'}` : `${it.name} 미리 보기`}
                        className={cn('relative grid h-32 place-items-center px-3 text-center', tier.stage)}
                      >
                        <span className={cn('absolute top-2 left-2 rounded-full px-1.5 py-px text-[10px] font-bold', tier.chip)}>{tier.label}</span>
                        {(ANIMATED_DECOS.has(it.id) || ANIMATED_EFFECTS.has(it.id) || ANIMATED_TITLES.has(it.id)) && (
                          <span className="absolute top-2 right-2 rounded-full bg-surface px-1.5 py-px text-[10px] font-medium text-text-muted">움직임</span>
                        )}
                        <AnimatePresence>
                          {owned && (
                            <motion.span
                              initial={{ scale: 0 }}
                              animate={{ scale: 1 }}
                              exit={{ scale: 0 }}
                              transition={spring.snappy}
                              className="absolute right-2 bottom-2 inline-flex items-center gap-0.5 rounded-full bg-success py-px pr-1.5 pl-1 text-[10px] font-bold text-bg"
                            >
                              <Check className="size-2.5" strokeWidth={3.5} />
                              보유
                            </motion.span>
                          )}
                        </AnimatePresence>
                        {it.kind === 'frame' ? (
                          <UserAvatar name={name} url={me?.avatarUrl ?? null} frame={it.id} className="size-14 text-[20px]" />
                        ) : it.kind === 'effect' ? (
                          <span ref={pauseOffscreen} className={cn('max-w-full truncate text-[18px] font-bold', `name-fx ${EFFECT_CLASS[it.id] ?? ''}`)}>
                            {name}
                          </span>
                        ) : (
                          <TitleChip design={it.id} text="나만의 칭호" className="text-[16px]" />
                        )}
                      </button>
                      <div className="flex flex-1 flex-col gap-2.5 px-3 pt-2.5 pb-3">
                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-semibold">{it.name}</p>
                          {it.description && <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-text-subtle">{it.description}</p>}
                        </div>
                        <div className="mt-auto flex gap-1.5">
                          <Swap id={state} className="min-w-0 flex-1">
                            {state === 'guest' ? (
                              <Link
                                to="/login"
                                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border-strong text-[13px] font-semibold text-text-muted"
                              >
                                <PointCoin3D className="size-4" />
                                {won(it.price)}
                              </Link>
                            ) : state === 'buy' ? (
                              <Button
                                variant="primary"
                                className="h-9 w-full text-[13px] font-semibold"
                                icon={<PointCoin3D className="size-4" />}
                                onClick={() => setPreviewing(it)}
                              >
                                {won(it.price)}
                              </Button>
                            ) : state === 'owned' ? (
                              <Button variant="secondary" className="h-9 w-full text-[13px]" onClick={() => toggle(it)}>
                                고르기
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                className="h-9 w-full text-[13px] text-accent"
                                icon={<Check className="size-3.5" />}
                                onClick={() => toggle(it)}
                              >
                                {state === 'worn' ? '착용 중' : '골랐어요'}
                              </Button>
                            )}
                          </Swap>
                          {owned && it.kind === 'title' && (
                            <Tooltip label="칭호 글자 바꾸기" side="top">
                              <button
                                type="button"
                                aria-label="칭호 글자 바꾸기"
                                onClick={() => setTitling({ item: it, mode: 'text' })}
                                className="grid size-9 shrink-0 place-items-center rounded-xl border border-border-strong text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
                              >
                                <PencilLine className="size-4" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                    </motion.li>
                  );
                })}
            </ul>
          )}
        </Swap>
      </div>

      <PreviewDialog
        item={previewing}
        me={{ name, avatarUrl: me?.avatarUrl ?? null, frame: pick('frame'), effect: pick('effect') }}
        balance={balance}
        onClose={() => setPreviewing(null)}
        onBuy={async (it) => {
          if (it.kind === 'title') {
            setPreviewing(null);
            setTitling({ item: it, mode: 'buy' });
            return;
          }
          await buy(it);
        }}
      />
      <TitleDialog
        open={titling}
        saved={savedTitle}
        balance={balance}
        onClose={() => setTitling(null)}
        onDone={async (it, mode, text) => {
          // 사기: 산 뒤 글자 → 골라 둠(저장해야 달림) · 연출 / 글자만: 바로 저장 (고르던 중이면 그 칭호를 고름)
          if (mode === 'buy') await buyItem(it.id);
          await setTitleText(text);
          await refresh();
          if (titling?.select) setDraft((d) => ({ ...d, title: it.id }));
          setTitling(null);
          if (mode === 'buy') {
            setDraft((d) => ({ ...d, title: it.id }));
            setWon(it);
          } else toast('칭호 글자를 바꿨어요', 'success');
        }}
      />
      <SaveBar
        show={dirty}
        labels={[...changedKinds.map((k) => KIND_NAME[k]), ...(badgeChanged.length ? ['배지'] : [])]}
        problem={null}
        saving={saving}
        nudge={0}
        onSave={() => void saveAll()}
        onReset={() => {
          setDraft({});
          setBadgeDraft({});
        }}
      />
      <PurchaseCelebration item={won_} me={{ name, avatarUrl: me?.avatarUrl ?? null, titleText: savedTitle || null }} onClose={() => setWon(null)} />
    </div>
  );
}

/** 안 가진 물건 미리보기: 지금 내 모습에 이 물건만 입혀 크게 → 그 자리에서 사기 */
function PreviewDialog({
  item,
  me,
  balance,
  onClose,
  onBuy,
}: {
  item: ShopItem | null;
  me: { name: string; avatarUrl: string | null; frame: string | null; effect: string | null };
  balance: number;
  onClose: () => void;
  onBuy: (it: ShopItem) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const last = useRef<ShopItem | null>(null);
  if (item) last.current = item;
  const it = item ?? last.current;
  const tier = it ? TIER_LOOK[tierOf(it.price)] : null;
  const short = it ? balance < it.price : false;
  return (
    <Dialog open={!!item} onClose={onClose} title={it ? `‘${it.name}’ ${KIND_NAME[it.kind]}` : ''} description={it?.description || undefined}>
      {it && tier && (
        <>
          <div className={cn('relative flex flex-col items-center gap-3 rounded-2xl px-4 pt-8 pb-6', tier.stage)}>
            <span className={cn('absolute top-3 left-3 rounded-full px-2 py-0.5 text-[11px] font-bold', tier.chip)}>{tier.label}</span>
            <UserAvatar name={me.name} url={me.avatarUrl} frame={it.kind === 'frame' ? it.id : me.frame} className="size-20 text-[28px]" />
            <span
              className={cn(
                'max-w-full truncate text-[22px] font-bold',
                (it.kind === 'effect' ? it.id : me.effect) && `name-fx ${EFFECT_CLASS[it.kind === 'effect' ? it.id : me.effect!]}`,
              )}
            >
              {me.name}
            </span>
            {it.kind === 'title' && <TitleChip design={it.id} text="나만의 칭호" className="text-[18px]" />}
          </div>
          <p className={cn('mt-3 text-center text-[13px]', short ? 'text-danger' : 'text-text-muted')}>
            {short ? `포인트가 ${won(it.price - balance)} 모자라요` : `사면 남는 포인트 ${won(balance - it.price)} · 사고 나서 저장하면 착용돼요`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              닫기
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={short}
              icon={<PointCoin3D className="size-4" />}
              onClick={async () => {
                setBusy(true);
                try {
                  await onBuy(it);
                } catch (e) {
                  toast((e as Error).message, 'danger');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {won(it.price)} 사기
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function Ledger({ names }: { names: Map<string, string> }) {
  const ledger = useLedger();
  if (ledger.isPending)
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="size-6 text-text-subtle" />
      </div>
    );
  const list = ledger.data ?? [];
  if (list.length === 0) return <p className="py-12 text-center text-sm text-text-muted">아직 포인트 내역이 없어요.</p>;
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
      {list.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]">{e.note ?? (e.reason === 'purchase' && e.item ? `상점 · ‘${names.get(e.item) ?? e.item}’` : REASON_LABEL[e.reason])}</p>
            <p className="text-[12px] text-text-subtle">{formatPostDate(e.createdAt, 'relative')}</p>
          </div>
          <span className={cn('shrink-0 text-[14px] font-semibold tabular-nums', e.amount > 0 ? 'text-success' : 'text-text-muted')}>
            {e.amount > 0 ? '+' : ''}
            {won(e.amount)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 칭호 글자 창: 글자를 정하며 미리 보고 → 사기(글자와 함께) · 글자만 바꾸기 */
function TitleDialog({
  open,
  saved,
  balance,
  onClose,
  onDone,
}: {
  open: { item: ShopItem; mode: 'buy' | 'text'; select?: boolean } | null;
  saved: string;
  balance: number;
  onClose: () => void;
  onDone: (it: ShopItem, mode: 'buy' | 'text', text: string) => Promise<void>;
}) {
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  // 열 때마다 지금 글자로
  useEffect(() => {
    if (open) setText(saved);
  }, [open, saved]);
  const it = open?.item;
  const clean = text.trim().replace(/\s+/g, ' ');
  const len = [...clean].length;
  const ok = len >= 1 && len <= 12 && (open?.mode === 'buy' || !!open?.select || clean !== saved);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={!!open}
      onClose={onClose}
      title={open?.mode === 'buy' ? `‘${it?.name}’ 칭호 사기` : '칭호 글자 정하기'}
      description={
        open?.mode === 'buy'
          ? `칭호에 쓸 글자를 정해요. ${won(it?.price ?? 0)} 포인트를 써요. 사고 나서 저장하면 달려요. (남는 포인트 ${won(Math.max(0, balance - (it?.price ?? 0)))})`
          : '칭호에 쓸 글자를 정해요. 이름 옆에 이 칭호가 보여요.'
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (it && open && ok) void run(() => onDone(it, open.mode, clean));
        }}
      >
        <div className="grid h-24 place-items-center rounded-2xl bg-surface-2/50 text-[22px]">
          {it && <TitleChip design={it.id} text={clean || '나만의 칭호'} />}
        </div>
        <div className="mt-4 flex items-center justify-between text-[13px]">
          <label htmlFor="title-text" className="font-medium text-text-muted">
            칭호 글자
          </label>
          <span className={cn('text-xs tabular-nums', len > 12 ? 'text-danger' : 'text-text-subtle')}>{len}/12</span>
        </div>
        <input
          id="title-text"
          data-autofocus
          value={text}
          maxLength={20}
          placeholder="예: 새벽 수다러"
          onChange={(e) => setText(e.target.value.replace(/[\u0000-\u001f\u007f]/g, ''))}
          className="mt-1.5 h-11 w-full rounded-xl border border-border-strong bg-bg px-3.5 text-[15px] outline-none transition-colors focus:border-accent"
        />
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!ok} icon={open?.mode === 'buy' ? <PointCoin3D className="size-4" /> : undefined}>
            {open?.mode === 'buy' ? `${won(it?.price ?? 0)} 사기` : '저장'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** 받은 배지: 이름 옆에 보이기 (저장 막대로 저장) */
function BadgesPanel({ badges, draft, onChange }: { badges: MyBadge[]; draft: Record<string, boolean>; onChange: (id: string, hidden: boolean) => void }) {
  const known = badges.filter((b) => BADGE_LOOK[b.id]);
  if (known.length === 0)
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-12 text-center">
        <p className="text-[14px] font-medium">아직 받은 배지가 없어요</p>
        <p className="mt-1 text-[13px] text-text-muted">이벤트에 참여하면 기념 배지를 받을 수 있어요.</p>
        <Link to="/events" className="mt-4 rounded-xl bg-accent px-4 py-2 text-[14px] font-medium text-on-accent transition-colors hover:bg-accent-hover">
          이벤트 보기
        </Link>
      </div>
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {known.map((b, i) => {
        const Icon = BADGE_LOOK[b.id]!.icon;
        const info = BADGE_INFO[b.id];
        const hidden = draft[b.id] ?? b.hidden;
        return (
          <motion.li
            key={b.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.smooth, delay: i * 0.04 }}
            className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4"
          >
            <div className="flex items-center gap-3.5">
              <motion.span animate={{ opacity: hidden ? 0.4 : 1, scale: hidden ? 0.92 : 1 }} transition={spring.smooth} className="grid shrink-0">
                <Icon className="size-12" />
              </motion.span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{info?.name ?? b.id}</p>
                {info?.description && <p className="mt-0.5 text-[12.5px] leading-snug text-text-muted">{info.description}</p>}
                <p className="mt-1 text-[11.5px] text-text-subtle">{new Date(b.awardedAt).toLocaleDateString('ko-KR')} 받음</p>
              </div>
            </div>
            <div className="border-t border-border pt-3">
              <Switch
                label="이름 옆에 보이기"
                description="끄면 이름 옆에서만 사라지고, 받은 기록은 남아요"
                checked={!hidden}
                onChange={(v) => onChange(b.id, !v)}
              />
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}
