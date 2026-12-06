import { useQueryClient } from '@tanstack/react-query';
import { cleanSlug, useLatinInput } from '@/lib/latinInput';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CircleAlert, Copy, ImagePlus, Lock, Type, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Navigate, useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { ImageCropDialog, type CropResult } from '@/components/image/ImageCropDialog';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { StackAvatar } from '@/components/StackAvatar';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { LogoColorSwatches } from '../LogoColorSwatches';
import { DeletionNotice } from '../deletion';
import { deleteStack } from '../api';
import { useClasses, useMyStatus, type MyStatus, type Permission } from '../members/api';
import { stackKeys, useStack } from '../queries';
import { useBoards } from '../boards/api';
import { BoardsSettings, useBoardsDraft } from './BoardsSettings';
import { ClassesSettings, useClassesDraft } from './ClassesSettings';
import { JoinSettings, useJoinDraft } from './JoinSettings';
import { MembersSettings, useMemberEditsDraft } from './MembersSettings';
import type { StackSummary } from '../types';
import { SaveBar } from './SaveBar';
import { SECTIONS, type SettingsSection } from './sections';
import { SettingsNav } from './SettingsNav';
import { DESC_MAX, NAME_MAX, useBasicDraft, type BasicDraft } from './useBasicDraft';
import { BannerField } from './BannerField';
import { ReportsPanel } from '@/features/reports/ReportsPanel';
import { AuditLogPanel } from './AuditLog';
import { WelcomeSettings } from './WelcomeSettings';
import { PromotionSettings, usePromotionsDraft } from './PromotionSettings';
import { usePromotionRules } from '../members/promotions';
import { Collapse } from '@/components/ui/Collapse';
import { useStackTitle } from '@/hooks/usePageTitle';

const stackUrl = (slug: string) => `${window.location.host}${import.meta.env.BASE_URL}s/${slug}`;

/** Stack 설정 (운영진): 왼쪽 설정 메뉴에서 고른 항목을 오른쪽에 */
export function StackSettingsPage() {
  const { stackSlug, section } = useParams();
  const { data: stack, isPending } = useStack(stackSlug);
  useStackTitle(stack?.name, '설정');
  const status = useMyStatus(stack?.id);
  const uid = useUserId();
  // 로그인 안 했으면 권한 조회 없이 바로 안내
  if (isPending || (stack && uid && status.isPending)) return null;
  if (!stack) return <NotFoundPage />;
  const my = status.data;
  // 관리 권한이 하나라도 있어야 (소유자 · 운영진 · 권한 있는 클래스)
  if (!my || my.permissions.length === 0) return <NoAccess />;

  const sections = SECTIONS.filter((s) => (s.ownerOnly ? my.role === 'owner' : s.need.some((p) => my.permissions.includes(p))));
  if (sections.length === 0) return <NoAccess />;
  const current = sections.find((s) => s.id === (section ?? 'general')) ?? (section ? undefined : sections[0]);
  if (!current) return <Navigate to={`/s/${stack.slug}/settings`} replace />;
  return <SettingsBody key={stack.id} stack={stack} status={my} sections={sections} current={current} />;
}

function SettingsBody({ stack, status, sections, current }: { stack: StackSummary; status: MyStatus; sections: SettingsSection[]; current: SettingsSection }) {
  const role = status.role;
  const can = (p: Permission) => status.permissions.includes(p);
  const serverClasses = useClasses(stack.id);
  useStackTitle(stack.name, current.label, '설정');
  const serverBoards = useBoards(stack.id);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const scheduled = !!stack.deletionScheduledFor;

  // 메뉴마다 고치는 중인 값 — 저장 막대에서 한꺼번에 저장/되돌리기 (기본 정보 · 참여 · 클래스 · 멤버)
  const basic = useBasicDraft(stack);
  const join = useJoinDraft(stack);
  const classes = useClassesDraft(stack.id, serverClasses.data, status);
  const memberEdits = useMemberEditsDraft(stack.id);
  const boards = useBoardsDraft(stack.id, serverBoards.data);
  const serverPromotions = usePromotionRules(stack.id);
  const promotions = usePromotionsDraft(stack.id, serverPromotions.data, classes.list, serverClasses.data, status);
  const drafts = [
    ...(can('manage_info') ? [basic] : []),
    ...(can('manage_joins') ? [join] : []),
    ...(can('manage_classes') ? [classes, promotions] : []),
    ...(can('manage_boards') ? [boards] : []),
    ...(can('manage_classes') || role === 'owner' ? [memberEdits] : []),
  ];
  const changed = drafts.filter((d) => d.dirty);
  const dirty = changed.length > 0 && !scheduled;
  const problem = changed.map((d) => d.problem).find(Boolean) ?? null;
  const [saving, setSaving] = useState(false);
  const [nudge, setNudge] = useState(0);
  const allowNav = useRef(false);

  // 저장하지 않고 설정 밖으로 나가려 하면 막고 저장 막대를 흔듦 (설정 메뉴끼리는 자유롭게)
  const blocker = useBlocker(({ nextLocation }) => dirty && !allowNav.current && !nextLocation.pathname.startsWith(`/s/${stack.slug}/settings`));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    setNudge((n) => n + 1);
    blocker.reset();
  }, [blocker]);
  // 탭 닫기 · 새로고침
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);
  useEffect(() => {
    if (!dirty) setNudge(0);
  }, [dirty]);

  const saveAll = async () => {
    if (problem || saving) return;
    setSaving(true);
    try {
      let newSlug = stack.slug;
      // 순서: 기본 정보 → 참여 → 클래스(새 클래스 먼저 만들어야 멤버에게 줄 수 있음) → 멤버
      if (basic.dirty && can('manage_info')) newSlug = await basic.save();
      if (join.dirty && can('manage_joins')) await join.save();
      if (classes.dirty && can('manage_classes')) await classes.save();
      // 등업 규칙은 클래스 다음 (새 클래스에 규칙을 걸 수 있게)
      if (promotions.dirty && can('manage_classes')) await promotions.save();
      if (boards.dirty && can('manage_boards')) await boards.save();
      if (memberEdits.dirty) await memberEdits.save();
      await qc.invalidateQueries({ queryKey: ['stack-classes', stack.id] });
      await qc.invalidateQueries({ queryKey: ['stack-promotions', stack.id] });
      await qc.invalidateQueries({ queryKey: ['stack-boards', stack.id] });
      await qc.invalidateQueries({ queryKey: ['stack-status', stack.id] });
      if (newSlug !== stack.slug) {
        // 새 주소 화면이 비지 않게 미리 채워 두고 이동
        qc.setQueryData(stackKeys.detail(newSlug), { ...stack, slug: newSlug });
        allowNav.current = true;
        navigate(pathname.replace(`/s/${stack.slug}/settings`, `/s/${newSlug}/settings`), { replace: true });
      }
      await qc.invalidateQueries({ queryKey: ['stacks'] });
      toast('변경 사항을 저장했어요', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setSaving(false);
      allowNav.current = false;
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col md:flex-row md:gap-8 md:px-6 md:py-8 lg:gap-12 lg:px-10 lg:py-10">
      <SettingsNav slug={stack.slug} sections={sections} current={current.id} />
      <div className="min-w-0 flex-1 px-5 pt-6 pb-32 md:p-0 md:pb-32">
        {/* 삭제 예정이면 어느 메뉴에서든 위에 안내 + 취소 */}
        <Reveal show={scheduled}>
          <DeletionNotice stack={stack} isOwner={role === 'owner'} />
        </Reveal>
        <SectionSwap id={current.id} index={sections.indexOf(current)}>
          <h1 className={cn('text-2xl font-semibold tracking-tight', current.danger && 'text-danger')}>{current.label}</h1>
          <p className="mt-1.5 text-[15px] text-text-muted">{current.desc}</p>
          <div className="mt-6">
            {current.id === 'general' ? (
              <BasicInfo draft={basic} stack={stack} locked={scheduled} />
            ) : current.id === 'boards' ? (
              <BoardsSettings
                stackSlug={stack.slug}
                draft={boards}
                classes={can('manage_classes') ? classes.list : (serverClasses.data ?? []).map((c) => ({ ...c }))}
                disabled={scheduled}
              />
            ) : current.id === 'members' ? (
              <MembersSettings
                stack={stack}
                status={status}
                classes={can('manage_classes') ? classes.list : (serverClasses.data ?? []).map((c) => ({ ...c }))}
                draft={memberEdits}
                locked={scheduled}
              />
            ) : current.id === 'classes' ? (
              <ClassesSettings draft={classes} disabled={scheduled} />
            ) : current.id === 'promotion' ? (
              <PromotionSettings draft={promotions} classes={classes.list} slug={stack.slug} disabled={scheduled} />
            ) : current.id === 'join' ? (
              <JoinSettings stack={stack} draft={join} locked={scheduled} />
            ) : current.id === 'reports' ? (
              <ReportsPanel stackId={stack.id} siteAdmin={false} />
            ) : current.id === 'welcome' ? (
              <WelcomeSettings stack={stack} locked={scheduled} />
            ) : current.id === 'audit' ? (
              <AuditLogPanel stackId={stack.id} slug={stack.slug} />
            ) : (
              <Swap id={scheduled ? 'requested' : 'zone'}>
                {scheduled ? (
                  <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-text-muted">
                    삭제를 요청했어요. 위 안내에서 남은 시간을 보고 취소할 수 있어요.
                  </p>
                ) : (
                  <DeleteZone stack={stack} />
                )}
              </Swap>
            )}
          </div>
        </SectionSwap>
      </div>
      <SaveBar
        show={dirty}
        labels={changed.map((d) => d.label)}
        problem={problem}
        saving={saving}
        nudge={nudge}
        onSave={() => void saveAll()}
        onReset={() => drafts.forEach((d) => d.reset())}
      />
    </div>
  );
}

const exitEase = [0.4, 0, 1, 1] as const;

/** 메뉴를 바꾸면 내용 전환: 아래 메뉴면 아래에서, 위 메뉴면 위에서 (휴대폰 가로 탭은 좌우) */
function SectionSwap({ id, index, children }: { id: string; index: number; children: ReactNode }) {
  const isPhone = useIsPhone();
  const last = useRef({ id, index, dir: 1 });
  if (last.current.id !== id) last.current = { id, index, dir: Math.sign(index - last.current.index) || 1 };
  const dir = last.current.dir;
  const axis = isPhone ? 'x' : 'y';
  return (
    <AnimatePresence mode="wait" initial={false} custom={dir} onExitComplete={() => document.getElementById('main')?.scrollTo({ top: 0 })}>
      <motion.div
        key={id}
        custom={dir}
        variants={{
          initial: (d: number) => ({ opacity: 0, x: axis === 'x' ? 14 * d : 0, y: axis === 'y' ? 14 * d : 0, filter: 'blur(3px)' }),
          animate: { opacity: 1, x: 0, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' }, transition: spring.smooth },
          exit: (d: number) => ({
            opacity: 0,
            x: axis === 'x' ? -8 * d : 0,
            y: axis === 'y' ? -8 * d : 0,
            filter: 'blur(2px)',
            transition: { duration: 0.12, ease: exitEase },
          }),
        }}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}


/** 높이까지 부드럽게 펼쳐지고 접히는 칸 (아래 내용이 툭 밀리지 않게) */
function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <Collapse initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.smooth}>
          <div className="pb-6">{children}</div>
        </Collapse>
      )}
    </AnimatePresence>
  );
}

// ── 기본 정보: 로고 · 이름 · 주소 (값은 페이지가 들고 있는 초안) ───────────────
function BasicInfo({ draft, stack, locked }: { draft: BasicDraft; stack: StackSummary; locked: boolean }) {
  const nameId = useId();
  const slugId = useId();
  const descId = useId();
  // 한글 조합 중에도 쳐 둔 글자가 지워지지 않게 (조합이 끝나면 한글만 빼고 정리)
  const slugInput = useLatinInput(draft.slug, draft.setSlug, cleanSlug);
  const { name, setName, slug, color, setColor, logo, setLogo, slugStatus, cleanName, icon, description, setDescription } = draft;
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <section
      inert={locked}
      aria-disabled={locked}
      className={cn('rounded-2xl border border-border bg-surface p-5 transition-opacity duration-300', locked && 'opacity-50')}
    >
      <div className="mb-6">
        <BannerField banner={draft.banner} onChange={draft.setBanner} />
      </div>
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        {/* 로고 */}
        <div className="flex shrink-0 flex-col items-center gap-3">
          <motion.button
            type="button"
            aria-label="로고 사진 올리기"
            onClick={() => fileRef.current?.click()}
            whileTap={{ scale: 0.96 }}
            transition={spring.snappy}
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
            className={cn(
              'relative size-24 overflow-hidden rounded-[26%] ring-2 ring-offset-4 ring-offset-surface transition-shadow duration-200',
              dragOver ? 'ring-accent' : 'ring-transparent',
            )}
          >
            <Swap id={icon.url ?? `letter:${color}:${cleanName[0] ?? ''}`}>
              <span className="block size-24 text-4xl">
                <StackAvatar name={cleanName || stack.name} icon={icon} />
              </span>
            </Swap>
          </motion.button>
          <div className="flex gap-1.5">
            <Button className="h-8 px-2.5 text-xs" icon={<ImagePlus className="size-3.5" />} onClick={() => fileRef.current?.click()}>
              사진
            </Button>
            <Button
              className="h-8 px-2.5 text-xs"
              variant={logo.kind === 'letter' ? 'secondary' : 'ghost'}
              icon={<Type className="size-3.5" />}
              onClick={() => setLogo({ kind: 'letter' })}
            >
              첫 글자
            </Button>
          </div>
          <AnimatePresence initial={false}>
            {logo.kind === 'letter' && (
              <Collapse
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={spring.smooth}
              >
                <LogoColorSwatches value={color} onChange={setColor} size="sm" className="w-[182px] p-1" />
              </Collapse>
            )}
          </AnimatePresence>
        </div>

        {/* 이름 · 주소 */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <label htmlFor={nameId} className="font-medium">
                이름
              </label>
              <span className={cn('text-xs tabular-nums', [...name].length > NAME_MAX ? 'text-danger' : 'text-text-subtle')}>
                <AnimatedNumber value={[...name].length} />/{NAME_MAX}
              </span>
            </div>
            <input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={NAME_MAX + 10}
              className="h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[15px] outline-none transition-colors focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor={slugId} className="mb-1.5 block text-sm font-medium">
              주소
            </label>
            <div className="flex h-10 items-center rounded-lg border border-border-strong bg-bg pl-3 transition-colors focus-within:border-accent">
              <span className="shrink-0 text-sm text-text-subtle">/s/</span>
              <input
                id={slugId}
                {...slugInput}
                autoCapitalize="none"
                spellCheck={false}
                className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] outline-none"
              />
              <CopyButton text={`${window.location.origin}${import.meta.env.BASE_URL}s/${stack.slug}`} />
            </div>
            <div className="mt-1.5 min-h-5 text-xs">
              <SlugHint status={slugStatus} />
            </div>
            <AnimatePresence initial={false}>
              {slug !== stack.slug && slugStatus === 'ok' && (
                <motion.p
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring.smooth}
                  className="flex items-start gap-1.5 overflow-hidden pt-1 text-xs text-warning"
                >
                  <TriangleAlert className="mt-px size-3.5 shrink-0" />
                  주소를 바꾸면 예전 주소({stackUrl(stack.slug)})로는 더 이상 들어올 수 없어요.
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <label htmlFor={descId} className="font-medium">
                소개 <span className="font-normal text-text-subtle">(선택)</span>
              </label>
              <span className={cn('text-xs tabular-nums', [...description].length > DESC_MAX ? 'text-danger' : 'text-text-subtle')}>
                <AnimatedNumber value={[...description].length} />/{DESC_MAX}
              </span>
            </div>
            <textarea
              id={descId}
              value={description}
              onChange={(e) => setDescription(e.target.value.replace(/[\r\n]+/g, ' '))}
              maxLength={DESC_MAX + 10}
              rows={2}
              placeholder="어떤 Stack 인지 짧게 소개해 주세요. 탐색에 보여요."
              className="w-full resize-none rounded-lg border border-border-strong bg-bg px-3 py-2 text-[14px] leading-relaxed outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
            />
          </div>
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
          setLogo({ kind: 'new', blob: r.blob, type: r.type, url: URL.createObjectURL(r.blob) });
          setFile(null);
        }}
        options={{ title: 'Stack 로고', shape: 'rounded', aspect: 1, outputWidth: 512, quality: 0.9 }}
      />
    </section>
  );
}

const HINTS: Record<string, { tone: 'muted' | 'ok' | 'bad'; text: string }> = {
  mine: { tone: 'muted', text: '지금 쓰고 있는 주소예요' },
  checking: { tone: 'muted', text: '확인하는 중…' },
  ok: { tone: 'ok', text: '사용할 수 있는 주소예요' },
  taken: { tone: 'bad', text: '이미 다른 Stack 이 쓰고 있어요' },
  reserved: { tone: 'bad', text: '사용할 수 없는 주소예요' },
  invalid: { tone: 'bad', text: '영문 소문자, 숫자, 하이픈(-)으로 3~32자 (하이픈은 처음·끝·연속 불가)' },
  error: { tone: 'bad', text: '확인하지 못했어요. 잠시 후 다시 시도해 주세요' },
};

function SlugHint({ status }: { status: string }) {
  const h = HINTS[status]!;
  return (
    <Swap id={status}>
      <span
        aria-live="polite"
        className={cn(
          'flex items-center gap-1',
          h.tone === 'ok' && 'text-success',
          h.tone === 'bad' && 'text-danger',
          h.tone === 'muted' && 'text-text-subtle',
        )}
      >
        {status === 'checking' && <Spinner className="size-3" />}
        {h.tone === 'ok' && <Check className="size-3.5" />}
        {h.tone === 'bad' && <CircleAlert className="size-3.5" />}
        {h.text}
      </span>
    </Swap>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="주소 복사"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1200);
        } catch {
          toast('복사하지 못했어요', 'danger');
        }
      }}
      className="grid h-full w-10 shrink-0 place-items-center rounded-r-lg text-text-subtle transition-colors hover:text-text"
    >
      <Swap id={copied ? 'ok' : 'copy'}>{copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}</Swap>
    </button>
  );
}

// ── Stack 삭제 (소유자) ─────────────────────────────────────────────────
function DeleteZone({ stack }: { stack: StackSummary }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);

  const close = () => {
    if (pending) return;
    setOpen(false);
    setText('');
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--c-danger)_35%,var(--c-border))] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-[15px] font-semibold">이 Stack 삭제하기</h2>
        <p className="mt-0.5 text-sm text-text-muted">3일 뒤 Stack 과 모든 소속 정보가 완전히 삭제돼요. 그 전에는 취소할 수 있어요.</p>
      </div>
      <Button variant="secondary" className="shrink-0 text-danger" onClick={() => setOpen(true)}>
        삭제하기
      </Button>
      <Dialog
        open={open}
        onClose={close}
        dismissable={!pending}
        title={`‘${stack.name}’ 을(를) 삭제할까요?`}
        description="3일 뒤 완전히 삭제되고, 그동안 Stack 은 닫혀 있어요. 완전히 삭제되기 전에는 이 화면에서 취소할 수 있어요."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (text.trim().toLowerCase() !== stack.slug || pending) return;
            setPending(true);
            try {
              await deleteStack(stack.slug, text);
              setPending(false);
              setOpen(false);
              setText('');
              // 대화상자가 다 닫힌 뒤에 화면을 "삭제 예정" 으로 (이 칸이 접히면서 대화상자가 툭 사라지지 않게)
              window.setTimeout(() => void qc.invalidateQueries({ queryKey: ['stacks'] }), 260);
              toast(`‘${stack.name}’ 은(는) 3일 뒤 완전히 삭제돼요`);
            } catch (err) {
              toast((err as Error).message, 'danger');
              setPending(false);
            }
          }}
        >
          <label className="block text-sm text-text-muted">
            확인을 위해 주소 <strong className="font-semibold text-text">{stack.slug}</strong> 를 입력해 주세요.
            <input
              data-autofocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={stack.slug}
              className="mt-2 h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[15px] text-text outline-none transition-colors placeholder:text-text-subtle focus:border-danger"
            />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={close} disabled={pending}>
              취소
            </Button>
            <Button variant="danger" type="submit" loading={pending} disabled={text.trim().toLowerCase() !== stack.slug}>
              삭제
            </Button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}

function NoAccess() {
  return (
    <div className="grid flex-1 place-items-center px-5 py-20 text-center">
      <div className="flex flex-col items-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-text-subtle">
          <Lock className="size-5" />
        </span>
        <h1 className="mt-4 text-xl font-semibold">관리 권한이 필요해요</h1>
        <p className="mt-1.5 text-sm text-text-muted">Stack 설정은 소유자 · 운영진, 또는 관리 권한이 있는 클래스를 가진 멤버만 볼 수 있어요.</p>
      </div>
    </div>
  );
}
