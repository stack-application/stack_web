import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Bookmark, ChevronLeft, ChevronRight, Copy, Ellipsis, Plus, Share, SquarePlus, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { StackLogo } from '@/components/StackLogo';
import { Button } from '@/components/ui/Button';
import { Layer } from '@/components/ui/Layer';
import { Swap } from '@/components/ui/Swap';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/**
 * 아이폰 · 아이패드 '홈 화면에 추가' 안내: 화면 그림으로 한 단계씩 + 실제 화면에서 누를 곳을 가리키는 화살표.
 * 브라우저마다 공유 버튼 자리가 달라서 나눔
 * - safari: 아래 가운데 공유 (예전 사파리)
 * - safari26: 아래 오른쪽 ⋯ → 공유 (새 사파리)
 * - chrome: 주소창 오른쪽 공유
 * - ipad: 위 오른쪽 공유
 */
export type IosKind = 'safari' | 'safari26' | 'chrome' | 'ipad';

export function iosKind(): IosKind {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ipad';
  if (/CriOS|EdgiOS|FxiOS/.test(ua)) return 'chrome';
  const v = Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0);
  return v >= 26 ? 'safari26' : 'safari';
}

/** 누를 곳 표시 (포인트 색 테두리가 숨 쉬듯) */
function Hot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('relative inline-grid place-items-center', className)}>
      <motion.span
        aria-hidden
        className="absolute -inset-1.5 rounded-xl ring-2 ring-accent"
        animate={{ opacity: [0.35, 1, 0.35], scale: [0.96, 1.04, 0.96] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />
      <span className="relative text-accent">{children}</span>
    </span>
  );
}

/** 휴대폰 화면 조각 (그림 틀) */
function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('overflow-hidden rounded-2xl border border-border-strong bg-bg', className)}>{children}</div>;
}

const Url = () => <span className="min-w-0 flex-1 truncate rounded-full bg-surface-2 px-3 py-1.5 text-center text-[11px] text-text-muted">stack.snode.kr</span>;

/** 1단계 그림: 공유(또는 ⋯) 버튼이 있는 줄 */
function ShareBar({ kind }: { kind: IosKind }) {
  if (kind === 'chrome' || kind === 'ipad')
    return (
      <Frame>
        <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2.5 text-text-subtle">
          {kind === 'ipad' && <ChevronLeft className="size-4 shrink-0" />}
          <Url />
          <Hot className="shrink-0">
            <Share className="size-[18px]" />
          </Hot>
          {kind === 'ipad' && <Plus className="size-4 shrink-0" />}
        </div>
        <div className="h-16" />
      </Frame>
    );
  if (kind === 'safari26')
    return (
      <Frame>
        <div className="h-16" />
        <div className="flex items-center gap-2 border-t border-border bg-surface px-3 py-2.5 text-text-subtle">
          <ChevronLeft className="size-4 shrink-0" />
          <Url />
          <Hot className="shrink-0">
            <Ellipsis className="size-[18px]" />
          </Hot>
        </div>
      </Frame>
    );
  return (
    <Frame>
      <div className="h-10" />
      <div className="px-3 pb-2">
        <Url />
      </div>
      <div className="flex items-center justify-around border-t border-border bg-surface px-3 py-2.5 text-text-subtle">
        <ChevronLeft className="size-[18px]" />
        <ChevronRight className="size-[18px]" />
        <Hot>
          <Share className="size-[18px]" />
        </Hot>
        <BookOpen className="size-[18px]" />
        <Copy className="size-[18px]" />
      </div>
    </Frame>
  );
}

/** 새 사파리: ⋯ 메뉴에서 공유 */
function MoreMenu() {
  return (
    <Frame className="p-2">
      <div className="ml-auto flex w-44 flex-col overflow-hidden rounded-xl border border-border bg-surface text-[12px]">
        {['책갈피 추가', '페이지에서 찾기'].map((t) => (
          <span key={t} className="border-b border-border px-3 py-2 text-text-muted">
            {t}
          </span>
        ))}
        <span className="flex items-center justify-between px-3 py-2 font-semibold text-text">
          공유
          <Hot>
            <Share className="size-4" />
          </Hot>
        </span>
      </div>
    </Frame>
  );
}

/** 공유 창: 목록 아래쪽 '홈 화면에 추가' */
function ShareSheet() {
  const rows: [string, ReactNode][] = [
    ['복사', <Copy key="c" className="size-4" />],
    ['읽기 목록에 추가', <BookOpen key="r" className="size-4" />],
    ['책갈피 추가', <Bookmark key="b" className="size-4" />],
  ];
  return (
    <Frame className="p-2">
      <div className="mb-2 flex items-center gap-2 px-1">
        <span className="grid size-7 place-items-center rounded-lg bg-surface-2 text-text">
          <StackLogo className="size-3.5" />
        </span>
        <span className="min-w-0 text-[11px] leading-tight">
          <span className="block font-semibold text-text">Stack</span>
          <span className="block text-text-subtle">stack.snode.kr</span>
        </span>
      </div>
      <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-[12px]">
        {rows.map(([t, icon]) => (
          <span key={t} className="flex items-center justify-between border-b border-border px-3 py-2 text-text-muted">
            {t}
            {icon}
          </span>
        ))}
        <span className="flex items-center justify-between px-3 py-2 font-semibold text-text">
          홈 화면에 추가
          <Hot>
            <SquarePlus className="size-4" />
          </Hot>
        </span>
      </div>
    </Frame>
  );
}

/** 마지막: 오른쪽 위 '추가' */
function AddSheet() {
  return (
    <Frame>
      <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-2.5 text-[12px]">
        <span className="text-text-muted">취소</span>
        <span className="font-semibold text-text">홈 화면에 추가</span>
        <Hot>
          <span className="px-1 font-semibold">추가</span>
        </Hot>
      </div>
      <div className="flex items-center gap-3 px-3 py-3">
        <span className="grid size-11 place-items-center rounded-xl border border-border bg-surface-2 text-text">
          <StackLogo className="size-5" />
        </span>
        <span className="min-w-0 flex-1 rounded-lg border border-border px-2.5 py-1.5 text-[12px] text-text">Stack</span>
      </div>
    </Frame>
  );
}

type Step = { pic: ReactNode; text: ReactNode };

function stepsFor(kind: IosKind): Step[] {
  const first: Step[] =
    kind === 'safari26'
      ? [
          {
            pic: <ShareBar kind={kind} />,
            text: (
              <>
                화면 <b>아래 오른쪽 ⋯ 버튼</b>을 눌러요.
              </>
            ),
          },
          {
            pic: <MoreMenu />,
            text: (
              <>
                메뉴에서 <b>공유</b>를 눌러요.
              </>
            ),
          },
        ]
      : [
          {
            pic: <ShareBar kind={kind} />,
            text:
              kind === 'safari' ? (
                <>
                  화면 <b>아래 가운데 공유 버튼</b>(네모에 위 화살표)을 눌러요. 안 보이면 화면을 살짝 아래로 내려 보세요.
                </>
              ) : kind === 'ipad' ? (
                <>
                  화면 <b>위 오른쪽 공유 버튼</b>(네모에 위 화살표)을 눌러요.
                </>
              ) : (
                <>
                  <b>주소창 오른쪽 공유 버튼</b>(네모에 위 화살표)을 눌러요.
                </>
              ),
          },
        ];
  return [
    ...first,
    {
      pic: <ShareSheet />,
      text: (
        <>
          목록을 위로 올려 <b>홈 화면에 추가</b>를 눌러요.
        </>
      ),
    },
    {
      pic: <AddSheet />,
      text: (
        <>
          오른쪽 위 <b>추가</b>를 누르면 끝! 이제 홈 화면의 <b>Stack</b> 아이콘으로 열어요.
        </>
      ),
    },
  ];
}

/** 안내 창 안: 그림 한 장씩 (이전 · 다음), 첫 단계에서 '지금 해 보기' 로 실제 화면에 화살표 */
export function IosSteps({ kind, onTry, onClose }: { kind: IosKind; onTry: () => void; onClose: () => void }) {
  const steps = stepsFor(kind);
  const [i, setI] = useState(0);
  const s = steps[i]!;
  const last = i === steps.length - 1;
  return (
    <div className="flex flex-col">
      <Swap id={`step-${i}`}>
        <div className="flex flex-col gap-3">
          {s.pic}
          <p className="flex gap-2.5 text-[14px] leading-relaxed [&_b]:font-semibold">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-on-accent">{i + 1}</span>
            <span className="min-w-0 flex-1">{s.text}</span>
          </p>
        </div>
      </Swap>
      {/* 몇 번째인지 */}
      <div className="mt-4 flex justify-center gap-1.5" aria-label={`${steps.length}단계 중 ${i + 1}단계`}>
        {steps.map((_, k) => (
          <motion.span
            key={k}
            className={cn('h-1.5 rounded-full', k === i ? 'bg-accent' : 'bg-border-strong')}
            animate={{ width: k === i ? 16 : 6 }}
            transition={spring.snappy}
          />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {i === 0 ? (
          <Button variant="secondary" onClick={onTry}>
            지금 해 보기
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => setI(i - 1)}>
            이전
          </Button>
        )}
        <Button variant="primary" onClick={() => (last ? onClose() : setI(i + 1))} data-autofocus>
          {last ? '알겠어요' : '다음'}
        </Button>
      </div>
    </div>
  );
}

/**
 * 실제 화면에서 누를 곳 가리키기: 브라우저 버튼이 있는 쪽(아래 · 위) 끝에 말풍선 + 화살표.
 * 누르거나 20초 지나면 사라짐
 */
export function IosPointer({ kind, show, onDone }: { kind: IosKind; show: boolean; onDone: () => void }) {
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(onDone, 20_000);
    return () => window.clearTimeout(t);
  }, [show, onDone]);
  const top = kind === 'chrome' || kind === 'ipad';
  const right = kind !== 'safari';
  const label = kind === 'safari26' ? '⋯' : '공유';
  return (
    <Layer>
      <AnimatePresence>
        {show && (
          <motion.div
            className={cn('pointer-events-none fixed inset-x-0 z-[120] flex px-3', top ? 'top-0' : 'bottom-0', right ? 'justify-end' : 'justify-center')}
            style={top ? { paddingTop: 'calc(env(safe-area-inset-top) + 6px)' } : { paddingBottom: 'calc(env(safe-area-inset-bottom) + 6px)' }}
            initial={{ opacity: 0, y: top ? -10 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: top ? -10 : 10 }}
            transition={spring.smooth}
          >
            <motion.button
              type="button"
              onClick={onDone}
              className={cn('pointer-events-auto flex items-center gap-2', top ? 'flex-col-reverse' : 'flex-col', right && 'items-end')}
              animate={{ y: top ? [0, -6, 0] : [0, 6, 0] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <span className="flex items-center gap-2 rounded-2xl bg-accent px-3.5 py-2.5 text-[13.5px] font-semibold text-on-accent shadow-[0_10px_30px_rgb(0_0_0/0.35)]">
                {top ? '위' : '아래'} {label} 버튼을 눌러요
                <X className="size-3.5 opacity-70" />
              </span>
              {/* 화살표 */}
              <svg viewBox="0 0 24 24" className={cn('size-7 text-accent', top && 'rotate-180', right && 'mr-3')} fill="currentColor" aria-hidden>
                <path d="M12 21 4 11h5V3h6v8h5z" />
              </svg>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </Layer>
  );
}
