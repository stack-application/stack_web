import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Crown, Flame, History, RotateCcw, Sparkles, Tag, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Collapse } from '@/components/ui/Collapse';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { UserAvatar } from '@/components/UserAvatar';
import { useUserId } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { ANIMATED_FRAMES, ANIMATED_TITLES, EFFECT_CLASS } from '@/features/looks/catalog';
import { PointCoin3D } from '@/features/looks/icons3d';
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
  setTitleText,
  useLedger,
  useMyItems,
  useShopItems,
  useShopRefresh,
  useWallet,
  type ItemKind,
  type ShopItem,
} from './api';
import { PurchaseCelebration } from './Celebration';
import { TIER_LOOK, tierOf } from './tiers';

type Tab = ItemKind | 'history';
const TABS: { value: Tab; label: string; icon: LucideIcon }[] = [
  { value: 'frame', label: '테두리', icon: Crown },
  { value: 'effect', label: '닉네임 효과', icon: Sparkles },
  { value: 'title', label: '칭호', icon: Tag },
  { value: 'history', label: '내역', icon: History },
];
const KIND_NAME: Record<ItemKind, string> = { frame: '테두리', effect: '닉네임 효과', title: '칭호' };
const won = (n: number) => n.toLocaleString('ko-KR');

/** 상점 (/shop): 포인트로 테두리 · 닉네임 효과 · 칭호를 사고 착용. 물건을 누르면 위 무대에 입혀 봄 */
export function ShopPage() {
  usePageTitle('상점');
  const uid = useUserId();
  const me = useMe().data;
  const wallet = useWallet().data;
  const items = useShopItems();
  const mine = useMyItems().data;
  const looks = useLooks(me?.id);
  const [tab, setTab] = useState<Tab>('frame');
  const [trying, setTrying] = useState<Partial<Record<ItemKind, string | null>>>({});
  const [buying, setBuying] = useState<ShopItem | null>(null);
  const [won_, setWon] = useState<ShopItem | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const refresh = useShopRefresh();
  // 칭호 글자 (입력하는 대로 무대 · 카드에 바로 보임)
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [titleFocus, setTitleFocus] = useState(0);
  const navigate = useNavigate();
  const savedTitle = mine?.titleText ?? '';
  const titleDraftValue = titleDraft ?? savedTitle;
  const all = items.data ?? [];
  const balance = wallet?.balance ?? 0;

  const pick = (kind: ItemKind) => (kind in trying ? trying[kind] : (mine?.equipped[kind] ?? null)) ?? null;
  const previewFrame = pick('frame');
  const previewEffect = pick('effect');
  const previewTitle = pick('title');
  const tryingAny = Object.keys(trying).length > 0;
  const name = me?.displayName ?? '내 이름';

  const forget = (kind: ItemKind) =>
    setTrying((t) => {
      const n = { ...t };
      delete n[kind];
      return n;
    });

  const equip = async (it: ShopItem, on: boolean) => {
    try {
      await equipItem(it.kind, on ? it.id : null);
      await refresh();
      forget(it.kind);
      toast(on ? `‘${it.name}’ 착용했어요` : `‘${it.name}’ 벗었어요`, 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pt-6 pb-16 lg:px-10 lg:pt-8">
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

      {/* 무대: 지금 내 모습 (물건을 누르면 입혀 봄) */}
      <section className="mt-6 overflow-hidden rounded-3xl border border-border bg-surface">
        <div className="relative flex flex-col items-center gap-4 px-6 pt-8 pb-6 sm:flex-row sm:items-center sm:gap-6 sm:px-8">
          <motion.div layout transition={spring.smooth} className="grid size-28 shrink-0 place-items-center">
            <UserAvatar name={name} url={me?.avatarUrl ?? null} frame={previewFrame} className="size-24 text-[34px]" />
          </motion.div>
          <div className="flex min-w-0 flex-1 flex-col items-center sm:items-start">
            <AnimatePresence initial={false}>
              {tryingAny && (
                <motion.span
                  key="trying"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={spring.snappy}
                  className="mb-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent"
                >
                  입혀 보는 중
                </motion.span>
              )}
            </AnimatePresence>
            <div className="flex max-w-full min-w-0 items-center gap-2 text-[26px] leading-tight font-bold tracking-tight">
              <Swap id={previewEffect ?? 'none'} inline className="min-w-0">
                <span className={cn('block truncate', previewEffect && `name-fx ${EFFECT_CLASS[previewEffect]}`)}>{name}</span>
              </Swap>
              <BadgeRow ids={looks.badges} />
            </div>
            <div className="mt-2 flex min-h-8 items-center gap-2 text-[20px]">
              <TitleChip design={previewTitle} text={titleDraftValue.trim() || null} />
              {!(previewTitle && titleDraftValue.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    // 칭호 탭의 '내 칭호 글자' 칸으로 (탭이 바뀐 뒤 칸에 커서)
                    if (!uid) return void navigate('/login');
                    setTab('title');
                    // 칸이 화면에 나타난 뒤 칸이 스스로 스크롤 · 커서 · 강조 (TitleTextField 의 focusSignal)
                    setTitleFocus((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 py-0.5 text-[13px] text-text-muted transition-colors hover:border-accent hover:text-accent"
                >
                  <Tag className="size-3.5" />
                  {previewTitle ? '칭호 글자 정하기' : '칭호 고르기'}
                </button>
              )}
            </div>
          </div>
          <AnimatePresence initial={false}>
            {tryingAny && (
              <motion.button
                key="reset"
                type="button"
                onClick={() => setTrying({})}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={spring.snappy}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border-strong px-3.5 text-[13px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text sm:absolute sm:top-5 sm:right-5"
              >
                <RotateCcw className="size-3.5" />
                원래대로
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* 아래 줄: 출석 · 모으는 법 */}
        <div className="flex items-center gap-3 border-t border-border px-5 py-3 text-[13px]">
          {uid ? (
            <span className="flex items-center gap-1.5 text-text-muted">
              <Flame className="size-4 text-warning" />
              출석 <b className="font-semibold text-text tabular-nums">{wallet?.streak ?? 0}</b>일 연속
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
        segments={TABS.filter((t) => t.value !== 'history' || uid).map((t) => ({ value: t.value, label: t.label, icon: <t.icon className="size-4" /> }))}
      />

      <div className="mt-4">
        <Swap id={tab}>
          {tab === 'history' ? (
            <Ledger names={new Map(all.map((i) => [i.id, i.name]))} />
          ) : items.isPending ? (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          ) : (
            <>
              {tab === 'title' && uid && (
                <TitleTextField
                  focusSignal={titleFocus}
                  value={titleDraftValue}
                  saved={savedTitle}
                  canUse={all.some((i) => i.kind === 'title' && mine?.owned.has(i.id))}
                  onChange={setTitleDraft}
                  onSaved={async () => {
                    await refresh();
                    setTitleDraft(null);
                  }}
                />
              )}
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {all
                  .filter((i) => i.kind === tab)
                  .map((it, i) => {
                    const owned = !!mine?.owned.has(it.id);
                    const worn = mine?.equipped[it.kind] === it.id;
                    const tried = pick(it.kind) === it.id;
                    const short = balance < it.price;
                    const tier = TIER_LOOK[tierOf(it.price)];
                    return (
                      <motion.li
                        key={it.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        whileHover={{ y: -3 }}
                        transition={{ ...spring.smooth, delay: Math.min(i, 8) * 0.03 }}
                        className={cn(
                          'relative flex flex-col overflow-hidden rounded-2xl border bg-surface transition-[border-color,box-shadow] duration-200',
                          tried ? 'border-accent shadow-[0_0_0_1px_var(--c-accent)]' : tier.ring,
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setTrying((t) => ({ ...t, [it.kind]: tried && it.kind in t ? (mine?.equipped[it.kind] ?? null) : it.id }))}
                          aria-pressed={tried}
                          aria-label={`${it.name} 입혀 보기`}
                          className={cn('relative grid h-32 place-items-center px-3 text-center', tier.stage)}
                        >
                          <span className={cn('absolute top-2 left-2 rounded-full px-1.5 py-px text-[10px] font-bold', tier.chip)}>{tier.label}</span>
                          {(ANIMATED_FRAMES.has(it.id) || ANIMATED_TITLES.has(it.id)) && (
                            <span className="absolute top-2 right-2 rounded-full bg-surface px-1.5 py-px text-[10px] font-medium text-text-muted">움직임</span>
                          )}
                          <AnimatePresence>
                            {owned && (
                              <motion.span
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                exit={{ scale: 0 }}
                                transition={spring.snappy}
                                className="absolute right-2 bottom-2 grid size-5 place-items-center rounded-full bg-success text-bg"
                                aria-label="가지고 있음"
                              >
                                <Check className="size-3" strokeWidth={3} />
                              </motion.span>
                            )}
                          </AnimatePresence>
                          {it.kind === 'frame' ? (
                            <UserAvatar name={name} url={me?.avatarUrl ?? null} frame={it.id} className="size-14 text-[20px]" />
                          ) : it.kind === 'effect' ? (
                            <span className={cn('max-w-full truncate text-[18px] font-bold', `name-fx ${EFFECT_CLASS[it.id] ?? ''}`)}>{name}</span>
                          ) : (
                            <TitleChip design={it.id} text="나만의 칭호" className="text-[16px]" />
                          )}
                        </button>
                        <div className="flex flex-1 flex-col gap-2.5 px-3 pt-2.5 pb-3">
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-semibold">{it.name}</p>
                            {it.description && <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-text-subtle">{it.description}</p>}
                          </div>
                          <div className="mt-auto">
                            <Swap id={!uid ? 'guest' : worn ? 'worn' : owned ? 'owned' : 'buy'}>
                              {!uid ? (
                                <Link
                                  to="/login"
                                  className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border-strong text-[13px] font-semibold text-text-muted"
                                >
                                  <PointCoin3D className="size-4" />
                                  {won(it.price)}
                                </Link>
                              ) : worn ? (
                                <Button
                                  variant="ghost"
                                  className="h-9 w-full text-[13px]"
                                  icon={<Check className="size-3.5" />}
                                  onClick={() => void equip(it, false)}
                                >
                                  착용 중
                                </Button>
                              ) : owned ? (
                                <Button variant="secondary" className="h-9 w-full text-[13px]" onClick={() => void equip(it, true)}>
                                  착용하기
                                </Button>
                              ) : (
                                <Button
                                  variant={short ? 'secondary' : 'primary'}
                                  disabled={short}
                                  className="h-9 w-full text-[13px] font-semibold"
                                  icon={<PointCoin3D className="size-4" />}
                                  onClick={() => setBuying(it)}
                                >
                                  {won(it.price)}
                                </Button>
                              )}
                            </Swap>
                          </div>
                        </div>
                      </motion.li>
                    );
                  })}
              </ul>
            </>
          )}
        </Swap>
      </div>

      <ConfirmDialog
        open={!!buying}
        onClose={() => setBuying(null)}
        title={buying ? `‘${buying.name}’ ${KIND_NAME[buying.kind]}을(를) 살까요?` : ''}
        description={buying ? `${won(buying.price)} 포인트를 쓰고 바로 착용해요. 남는 포인트는 ${won(Math.max(0, balance - buying.price))}이에요.` : undefined}
        confirmLabel="사기"
        onConfirm={async () => {
          if (!buying) return;
          const it = buying;
          try {
            await buyItem(it.id);
            await refresh();
            forget(it.kind);
            setWon(it);
          } catch (e) {
            toast((e as Error).message, 'danger');
          }
        }}
      />
      <PurchaseCelebration item={won_} me={{ name, avatarUrl: me?.avatarUrl ?? null, titleText: savedTitle || null }} onClose={() => setWon(null)} />
    </div>
  );
}

function Ledger({ names }: { names: Map<string, string> }) {
  const ledger = useLedger();
  if (ledger.isPending)
    return (
      <div className="grid place-items-center py-16">
        <Spinner />
      </div>
    );
  const list = ledger.data ?? [];
  if (list.length === 0) return <p className="py-12 text-center text-sm text-text-muted">아직 포인트 내역이 없어요.</p>;
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
      {list.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]">{e.reason === 'purchase' && e.item ? `상점 · ‘${names.get(e.item) ?? e.item}’` : REASON_LABEL[e.reason]}</p>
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

/** 칭호 글자: 직접 정함 (12자). 칭호 디자인을 하나라도 가져야 저장 */
function TitleTextField({
  focusSignal,
  value,
  saved,
  canUse,
  onChange,
  onSaved,
}: {
  /** 늘어날 때마다 이 칸으로 스크롤 · 커서 · 잠깐 강조 */
  focusSignal: number;
  value: string;
  saved: string;
  canUse: boolean;
  onChange: (v: string) => void;
  onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusSignal) return;
    // 탭 전환 애니메이션이 자리 잡은 뒤
    const t = window.setTimeout(() => {
      box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.current?.focus({ preventScroll: true });
      setFlash(true);
    }, 220);
    const off = window.setTimeout(() => setFlash(false), 1600);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(off);
    };
  }, [focusSignal]);
  const len = [...value.trim()].length;
  const dirty = value.trim() !== saved;
  const save = async () => {
    if (busy || !dirty || len > 12) return;
    setBusy(true);
    try {
      await setTitleText(value.trim());
      await onSaved();
      toast(value.trim() ? '칭호를 바꿨어요' : '칭호 글자를 지웠어요', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      ref={box}
      className={cn(
        'mb-4 rounded-2xl border bg-surface p-4 transition-[border-color,box-shadow] duration-500',
        flash ? 'border-accent shadow-[0_0_0_3px_var(--c-accent-soft)]' : 'border-border',
      )}
    >
      <div className="flex items-center justify-between text-[13px]">
        <label htmlFor="title-text" className="font-semibold">
          내 칭호 글자
        </label>
        <span className={cn('text-xs tabular-nums', len > 12 ? 'text-danger' : 'text-text-subtle')}>{len}/12</span>
      </div>
      <p className="mt-0.5 text-[12px] text-text-subtle">
        {canUse ? '쓰는 대로 위 무대에 바로 보여요.' : '칭호 디자인을 하나 사면 글자를 정할 수 있어요. 먼저 써 보며 골라 보세요.'}
      </p>
      <form
        className="mt-2.5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          ref={input}
          id="title-text"
          value={value}
          maxLength={20}
          placeholder="예: 새벽 수다러"
          onChange={(e) => onChange(e.target.value.replace(/[\u0000-\u001f\u007f]/g, ''))}
          className="h-10 min-w-0 flex-1 rounded-xl border border-border-strong bg-bg px-3 text-[14px] outline-none transition-colors focus:border-accent"
        />
        <Button type="submit" variant="primary" loading={busy} disabled={!canUse || !dirty || len > 12} className="h-10 shrink-0">
          저장
        </Button>
      </form>
    </div>
  );
}
