import { useQueryClient } from '@tanstack/react-query';
import { cleanSlug, useLatinInput } from '@/lib/latinInput';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, CircleAlert, ImagePlus, LogIn, Type, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ImageCropDialog, type CropResult } from '@/components/image/ImageCropDialog';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { StackAvatar } from '@/components/StackAvatar';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useAuth, useUserId } from '@/features/auth/session';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { LogoColorSwatches } from '../LogoColorSwatches';
import { checkStackSlug, createStack, isValidSlug, STACK_COLORS, suggestSlug, type SlugStatus } from '../api';
import type { StackIcon } from '../types';
import { usePageTitle } from '@/hooks/usePageTitle';

const NAME_MAX = 40;
const STEPS = ['이름', '주소', '로고', '확인'] as const;
const COLORS = STACK_COLORS;

const stackUrl = (slug: string) => `${window.location.host}${import.meta.env.BASE_URL}s/${slug || '…'}`;

/** 단계 전환: 다음이면 오른쪽에서, 이전이면 왼쪽에서 */
const slide: Variants = {
  enter: (d: number) => ({ opacity: 0, x: 36 * d, filter: 'blur(6px)' }),
  center: { opacity: 1, x: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } },
  exit: (d: number) => ({ opacity: 0, x: -28 * d, filter: 'blur(4px)', transition: { duration: 0.16 } }),
};

type Logo = { blob: Blob; type: 'image/webp' | 'image/jpeg'; url: string };

/**
 * Stack 만들기: 이름 → 주소 → 로고 → 확인. 오른쪽에서 실시간 미리보기.
 */
export function CreateStackPage() {
  usePageTitle('Stack 만들기');
  const signedIn = useAuth((s) => !!s.session);
  const ready = useAuth((s) => s.ready);
  if (!ready) return null;
  if (!signedIn) return <NeedLogin />;
  return <Wizard />;
}

function Wizard() {
  const uid = useUserId()!;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<SlugStatus | 'checking' | 'idle' | 'error'>('idle');
  const [color, setColor] = useState(() => COLORS[Math.floor(Math.random() * 7)]!);
  const [logo, setLogo] = useState<Logo | null>(null);
  const [logoMode, setLogoMode] = useState<'image' | 'letter'>('letter');
  const [creating, setCreating] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const cleanName = name.replace(/\s+/g, ' ').trim();
  const icon: StackIcon = { url: logoMode === 'image' && logo ? logo.url : undefined, color };

  // 주소: 직접 고치기 전까지는 이름에서 추천
  useEffect(() => {
    if (!slugTouched) setSlug(suggestSlug(name));
  }, [name, slugTouched]);

  // 주소 실시간 확인
  useEffect(() => {
    if (!slug) return setSlugStatus('idle');
    if (!isValidSlug(slug)) return setSlugStatus('invalid');
    setSlugStatus('checking');
    const ac = new AbortController();
    const t = window.setTimeout(() => {
      checkStackSlug(slug, ac.signal)
        .then(setSlugStatus)
        .catch(() => !ac.signal.aborted && setSlugStatus('error'));
    }, 350);
    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [slug]);

  // 사진 미리보기 주소 정리
  useEffect(() => () => void (logo && URL.revokeObjectURL(logo.url)), [logo]);

  const canNext = [cleanName.length > 0 && [...cleanName].length <= NAME_MAX, slugStatus === 'ok', true, true][step]!;

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };
  const next = () => canNext && step < STEPS.length - 1 && go(step + 1);

  const submit = async () => {
    setCreating(true);
    try {
      const created = await createStack({
        uid,
        slug,
        name: cleanName,
        color,
        logo: logoMode === 'image' && logo ? { blob: logo.blob, type: logo.type } : null,
      });
      await qc.invalidateQueries({ queryKey: ['stacks'] });
      setDone(created);
      window.setTimeout(() => navigate(`/s/${created}`, { replace: true }), 1400);
    } catch (e) {
      toast((e as Error).message, 'danger');
      setCreating(false);
      if ((e as Error).message.includes('주소')) go(1);
    }
  };

  return (
    <div className="relative mx-auto grid w-full max-w-5xl gap-8 px-5 pt-6 pb-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14 lg:px-10 lg:pt-12">
      <section
        className="flex min-w-0 flex-col"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            if (step === STEPS.length - 1) void submit();
            else next();
          }
        }}
      >
        <Progress step={step} onJump={(i) => i < step && go(i)} />

        <div className="relative mt-8 min-h-[300px] lg:mt-12">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div key={step} custom={dir} variants={slide} initial="enter" animate="center" exit="exit" transition={spring.smooth}>
              {step === 0 && <NameStep name={name} onChange={setName} />}
              {step === 1 && (
                <SlugStep
                  slug={slug}
                  status={slugStatus}
                  onChange={(v) => {
                    setSlugTouched(true);
                    setSlug(v);
                  }}
                />
              )}
              {step === 2 && (
                <LogoStep
                  name={cleanName}
                  icon={icon}
                  mode={logoMode}
                  onMode={setLogoMode}
                  color={color}
                  onColor={setColor}
                  logo={logo}
                  onLogo={(l) => {
                    setLogo(l);
                    if (l) setLogoMode('image');
                  }}
                />
              )}
              {step === 3 && <ConfirmStep name={cleanName} slug={slug} icon={icon} onEdit={go} />}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-10 flex items-center justify-between gap-3">
          <motion.div initial={false} animate={{ opacity: step > 0 ? 1 : 0, x: step > 0 ? 0 : -8 }} transition={spring.snappy}>
            <Button
              variant="ghost"
              icon={<ArrowLeft className="size-4" />}
              disabled={step === 0 || creating}
              tabIndex={step > 0 ? 0 : -1}
              onClick={() => go(step - 1)}
            >
              이전
            </Button>
          </motion.div>
          {step < STEPS.length - 1 ? (
            <Button variant="primary" className="h-10 px-5" disabled={!canNext} onClick={next}>
              다음
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button variant="primary" className="h-11 px-6 text-[15px]" loading={creating} onClick={submit}>
              Stack 만들기
            </Button>
          )}
        </div>
      </section>

      <aside className="order-first lg:order-none">
        <div className="lg:sticky lg:top-12">
          <LivePreview name={cleanName} slug={slug} icon={icon} />
        </div>
      </aside>

      <AnimatePresence>{done && <Created name={cleanName} icon={icon} />}</AnimatePresence>
    </div>
  );
}

// ── 진행 표시 ───────────────────────────────────────────────────────────────
function Progress({ step, onJump }: { step: number; onJump: (i: number) => void }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs text-text-subtle">
        <span>
          <AnimatedNumber value={step + 1} className="font-semibold text-text" /> / {STEPS.length}
        </span>
        <Swap id={STEPS[step]!} inline>
          <span>{STEPS[step]}</span>
        </Swap>
      </div>
      <div className="mt-2 flex gap-1.5">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            aria-label={`${label} 단계${i < step ? '로 돌아가기' : ''}`}
            disabled={i >= step}
            onClick={() => onJump(i)}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-border-strong enabled:cursor-pointer"
          >
            <motion.span
              className="block h-full rounded-full bg-accent"
              initial={false}
              animate={{ width: i <= step ? '100%' : '0%' }}
              transition={{ ...spring.smooth, delay: i === step ? 0.05 : 0 }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

// ── 단계들 ──────────────────────────────────────────────────────────────────
function StepTitle({ title, desc }: { title: string; desc: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
      <p className="mt-2 text-[15px] text-text-muted">{desc}</p>
    </div>
  );
}

/** 밑줄이 포커스되면 왼쪽부터 포인트 색으로 차오르는 큰 입력칸 */
function BigInput({ id, lead, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { id: string; lead?: ReactNode }) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative">
      <div className="flex items-baseline gap-1">
        {lead}
        <input
          id={id}
          autoFocus
          {...props}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          className={cn(
            'min-w-0 flex-1 bg-transparent py-2 text-[26px] font-semibold tracking-tight outline-none placeholder:text-text-subtle/60 sm:text-[32px]',
            props.className,
          )}
        />
      </div>
      <div className="h-px bg-border-strong" />
      <motion.div
        className="absolute bottom-0 left-0 h-0.5 bg-accent"
        initial={false}
        animate={{ width: focused ? '100%' : '0%' }}
        transition={spring.smooth}
      />
    </div>
  );
}

function NameStep({ name, onChange }: { name: string; onChange: (v: string) => void }) {
  const id = useId();
  const len = [...name.trim()].length;
  return (
    <div>
      <StepTitle title="어떤 Stack 인가요?" desc="이름을 지어 주세요. 나중에 바꿀 수 있어요." />
      <label htmlFor={id} className="sr-only">
        Stack 이름
      </label>
      <BigInput id={id} value={name} onChange={(e) => onChange(e.target.value)} maxLength={NAME_MAX + 10} placeholder="예: 프론트엔드 개발자 모임" />
      <p className={cn('mt-2 text-right text-xs tabular-nums', len > NAME_MAX ? 'text-danger' : 'text-text-subtle')}>
        <AnimatedNumber value={len} />/{NAME_MAX}
      </p>
    </div>
  );
}

const SLUG_HINTS: Record<string, { tone: 'muted' | 'ok' | 'bad'; text: string }> = {
  idle: { tone: 'muted', text: '영문 소문자, 숫자, 하이픈(-)으로 3~32자' },
  checking: { tone: 'muted', text: '확인하는 중…' },
  ok: { tone: 'ok', text: '사용할 수 있는 주소예요' },
  taken: { tone: 'bad', text: '이미 다른 Stack 이 쓰고 있어요' },
  reserved: { tone: 'bad', text: '사용할 수 없는 주소예요' },
  invalid: { tone: 'bad', text: '영문 소문자, 숫자, 하이픈(-)으로 3~32자 (하이픈은 처음·끝·연속 불가)' },
  error: { tone: 'bad', text: '확인하지 못했어요. 잠시 후 다시 시도해 주세요' },
};

function SlugStep({ slug, status, onChange }: { slug: string; status: string; onChange: (v: string) => void }) {
  const id = useId();
  const h = SLUG_HINTS[status]!;
  // 한글 조합 중에도 쳐 둔 글자가 지워지지 않게 (조합이 끝나면 한글만 빼고 정리)
  const input = useLatinInput(slug, onChange, cleanSlug);
  return (
    <div>
      <StepTitle title="주소를 정해 주세요" desc="이 주소로 바로 Stack 에 들어올 수 있어요. 나중에 설정에서 바꿀 수 있어요." />
      <label htmlFor={id} className="sr-only">
        Stack 주소
      </label>
      <BigInput
        id={id}
        {...input}
        placeholder="my-stack"
        autoCapitalize="none"
        spellCheck={false}
        lead={<span className="shrink-0 text-[15px] text-text-subtle">/s/</span>}
      />
      <div className="mt-2.5 min-h-5 text-[13px]">
        <Swap id={status}>
          <span
            aria-live="polite"
            className={cn(
              'flex items-center gap-1.5',
              h.tone === 'ok' && 'text-success',
              h.tone === 'bad' && 'text-danger',
              h.tone === 'muted' && 'text-text-subtle',
            )}
          >
            {status === 'checking' && <Spinner className="size-3.5" />}
            {h.tone === 'ok' && <Check className="size-4" />}
            {h.tone === 'bad' && <CircleAlert className="size-4" />}
            {h.text}
          </span>
        </Swap>
      </div>
    </div>
  );
}

function LogoStep({
  name,
  icon,
  mode,
  onMode,
  color,
  onColor,
  logo,
  onLogo,
}: {
  name: string;
  icon: StackIcon;
  mode: 'image' | 'letter';
  onMode: (m: 'image' | 'letter') => void;
  color: string;
  onColor: (c: string) => void;
  logo: Logo | null;
  onLogo: (l: Logo | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  return (
    <div>
      <StepTitle title="로고를 골라 주세요" desc="사진을 올리거나, 이름 첫 글자에 색을 입힐 수 있어요." />
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        {/* 로고를 누르면 사진 고르기 (모서리 배지로 누를 수 있다는 걸 늘 보여 줌) · 끌어다 놓기도 */}
        <motion.div className="relative shrink-0" layout>
          <motion.button
            type="button"
            aria-label={logo ? '로고 사진 바꾸기' : '로고 사진 올리기'}
            onClick={() => fileRef.current?.click()}
            whileTap={{ scale: 0.97 }}
            transition={spring.snappy}
            className={cn(
              'group relative block size-28 cursor-pointer overflow-hidden rounded-[26%] shadow-[0_12px_32px_rgb(0_0_0/0.25)] ring-2 transition-[box-shadow] duration-200 outline-none focus-visible:ring-accent',
              dragOver ? 'ring-accent' : 'ring-transparent',
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) setFile(f);
            }}
          >
            <Swap id={icon.url ?? `letter:${icon.color}:${name[0] ?? ''}`} className="size-full">
              <span className="block size-28 text-5xl">
                <StackAvatar name={name || 'S'} icon={icon} />
              </span>
            </Swap>
            {/* 올리면 · 끌어 오면 살짝 어두워지며 사진 아이콘 (꾸밈) */}
            <span
              className={cn(
                'pointer-events-none absolute inset-0 grid place-items-center bg-bg/45 text-text opacity-0 transition-opacity duration-150 group-hover:opacity-100',
                dragOver && 'opacity-100',
              )}
            >
              <ImagePlus className="size-7" />
            </span>
          </motion.button>
          <span
            aria-hidden
            className="pointer-events-none absolute -right-1.5 -bottom-1.5 grid size-9 place-items-center rounded-full border border-border bg-surface text-text shadow-[0_4px_12px_rgb(0_0_0/0.18)]"
          >
            <ImagePlus className="size-4" />
          </span>
        </motion.div>

        <div className="flex w-full flex-col gap-4">
          <SegmentedControl
            label="로고 종류"
            value={mode}
            onChange={(m) => (m === 'image' && !logo ? fileRef.current?.click() : onMode(m))}
            segments={[
              { value: 'letter', label: '첫 글자', icon: <Type className="size-3.5" /> },
              { value: 'image', label: '사진', icon: <ImagePlus className="size-3.5" /> },
            ]}
          />
          <AnimatePresence mode="popLayout" initial={false}>
            {mode === 'letter' ? (
              <motion.div
                key="letter"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={spring.snappy}
                className="flex flex-wrap items-center gap-2"
              >
                <LogoColorSwatches value={color} onChange={onColor} />
              </motion.div>
            ) : (
              <motion.div
                key="image"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={spring.snappy}
                className="flex flex-wrap gap-2"
              >
                <Button icon={<ImagePlus className="size-4" />} onClick={() => fileRef.current?.click()}>
                  {logo ? '다른 사진' : '사진 고르기'}
                </Button>
                {logo && (
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="size-4" />}
                    onClick={() => {
                      onLogo(null);
                      onMode('letter');
                    }}
                  >
                    사진 빼기
                  </Button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          <p className="text-xs text-text-subtle">로고를 누르거나, 로고 위로 사진을 끌어다 놓아도 사진을 올릴 수 있어요.</p>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setFile(f);
          e.target.value = '';
        }}
      />
      <ImageCropDialog
        open={!!file}
        file={file}
        onClose={() => setFile(null)}
        onApply={async (r: CropResult) => {
          onLogo({ blob: r.blob, type: r.type, url: URL.createObjectURL(r.blob) });
          setFile(null);
        }}
        options={{ title: 'Stack 로고', shape: 'rounded', aspect: 1, outputWidth: 512, quality: 0.9 }}
      />
    </div>
  );
}

function ConfirmStep({ name, slug, icon, onEdit }: { name: string; slug: string; icon: StackIcon; onEdit: (step: number) => void }) {
  const rows = [
    { label: '이름', value: name, step: 0 },
    { label: '주소', value: stackUrl(slug), step: 1 },
  ];
  return (
    <div>
      <StepTitle title="이대로 만들까요?" desc="만든 다음 게시판과 클래스를 꾸며 나갈 수 있어요." />
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex items-center gap-4 p-4">
          <span className="size-14 shrink-0 overflow-hidden rounded-[26%] text-2xl">
            <StackAvatar name={name} icon={icon} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold">{name}</p>
            <p className="truncate text-sm text-text-muted">{stackUrl(slug)}</p>
          </div>
          <Button variant="ghost" className="h-8 px-2.5 text-xs" onClick={() => onEdit(2)}>
            로고 바꾸기
          </Button>
        </div>
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className="w-10 shrink-0 text-text-subtle">{r.label}</span>
            <span className="min-w-0 flex-1 truncate">{r.value}</span>
            <Button variant="ghost" className="h-8 px-2.5 text-xs" onClick={() => onEdit(r.step)}>
              고치기
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 실시간 미리보기 ─────────────────────────────────────────────────────────
function LivePreview({ name, slug, icon }: { name: string; slug: string; icon: StackIcon }) {
  const display = name || '새 Stack';
  const avatarKey = useMemo(() => icon.url ?? `${icon.color}:${display[0]}`, [icon.url, icon.color, display]);
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="mb-3 text-xs font-medium text-text-subtle">미리보기</p>

      {/* 사이드바에 보일 모습 */}
      <div className="rounded-xl border border-border bg-sidebar p-2">
        <p className="px-2 pb-1 text-[11px] text-text-subtle">내 Stack</p>
        <div className="flex h-9 items-center gap-2.5 rounded-lg bg-surface-2 px-2">
          <span className="size-6 shrink-0 overflow-hidden rounded-[7px] text-[13px]">
            <Swap id={avatarKey} className="size-6">
              <span className="block size-6">
                <StackAvatar name={display} icon={icon} />
              </span>
            </Swap>
          </span>
          <Swap id={display} className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium">{display}</span>
          </Swap>
        </div>
      </div>

      {/* Stack 안 헤더 + 주소 (큰 화면에서만) */}
      <div className="mt-3 hidden overflow-hidden rounded-xl border border-border bg-bg lg:block">
        <div className="flex h-10 items-center gap-2 border-b border-border px-2.5">
          <ArrowLeft className="size-3.5 text-text-subtle" />
          <span className="h-3.5 w-px bg-border" />
          <span className="size-5 shrink-0 overflow-hidden rounded-md text-[11px]">
            <Swap id={avatarKey} className="size-5">
              <span className="block size-5">
                <StackAvatar name={display} icon={icon} />
              </span>
            </Swap>
          </span>
          <Swap id={display} className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{display}</span>
          </Swap>
        </div>
        <div className="h-24 bg-[linear-gradient(transparent_70%,var(--c-surface))]" />
      </div>
      <div className="mt-3 hidden rounded-lg bg-bg px-3 py-2 lg:block">
        <p className="text-[11px] text-text-subtle">Stack 주소</p>
        <Swap id={slug || 'none'}>
          <p className="truncate text-[12px] text-text-muted">{stackUrl(slug)}</p>
        </Swap>
      </div>
    </div>
  );
}

// ── 완료 ────────────────────────────────────────────────────────────────────
function Created({ name, icon }: { name: string; icon: StackIcon }) {
  return (
    <motion.div
      className="fixed inset-0 z-[60] grid place-items-center bg-bg/80 backdrop-blur-md"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex flex-col items-center text-center">
        <motion.span
          className="size-24 overflow-hidden rounded-[26%] text-4xl shadow-[0_20px_48px_rgb(0_0_0/0.3)]"
          initial={{ scale: 0.6, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ ...spring.gentle, delay: 0.05 }}
        >
          <StackAvatar name={name} icon={icon} />
        </motion.span>
        <motion.p
          className="mt-6 text-2xl font-semibold tracking-tight"
          initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
          transition={{ ...spring.gentle, delay: 0.18 }}
        >
          {name}
        </motion.p>
        <motion.p
          className="mt-1.5 text-[15px] text-text-muted"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...spring.gentle, delay: 0.26 }}
        >
          Stack 이 만들어졌어요
        </motion.p>
      </div>
    </motion.div>
  );
}

function NeedLogin() {
  return (
    <div className="grid flex-1 place-items-center px-5 py-20 text-center">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">로그인이 필요해요</h1>
        <p className="mt-2 text-[15px] text-text-muted">Stack 을 만들려면 먼저 로그인해 주세요.</p>
        <Link
          to="/login?next=/new"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover"
        >
          <LogIn className="size-4" />
          Google 로 로그인
        </Link>
      </div>
    </div>
  );
}
