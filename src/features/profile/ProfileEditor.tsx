import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AtSign, Camera, Check, CircleAlert, ImagePlus, Undo2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ImageCropDialog, type CropResult } from '@/components/image/ImageCropDialog';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { Menu, MenuItem } from '@/components/ui/Menu';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { UserAvatar } from '@/components/UserAvatar';
import { meKey, type MyProfile } from '@/features/auth/useMe';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { checkHandle, HANDLE_RE, resetAvatar, setProfileBanner, setProfileBio, updateMyProfile, uploadAvatar, type HandleStatus } from './api';
import { BannerField } from '@/features/stacks/settings/BannerField';
import { Collapse } from '@/components/ui/Collapse';
import type { Banner } from '@/features/stacks/settings/useBasicDraft';

const NAME_MAX = 40;
const normalizeName = (v: string) => v.replace(/\s+/g, ' ').trim();
const normalizeHandle = (v: string) => v.replace(/^@+/, '').toLowerCase();

/** 설정 > 프로필: 사진 · 닉네임 · @아이디 */
export function ProfileEditor({ me }: { me: MyProfile }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <h2 className="text-[15px] font-semibold">프로필</h2>
      <p className="mt-0.5 text-sm text-text-muted">다른 사람에게 보이는 배너 · 사진 · 이름 · 소개예요.</p>
      <div className="mt-5">
        <ProfileBanner me={me} />
      </div>
      <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-start">
        <AvatarEditor me={me} />
        <NameForm me={me} />
      </div>
    </section>
  );
}

// 소개 글: 160자 · 4줄까지 (비우고 저장하면 지움)
const BIO_MAX = 160;
const BIO_LINES = 4;

// ── 프로필 배너 (고른 뒤 '저장'을 눌러야 반영 · '취소'면 원래대로) ─────────────────────
function ProfileBanner({ me }: { me: MyProfile }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const saved: Banner = me.bannerPath && me.bannerUrl ? { kind: 'keep', path: me.bannerPath, url: me.bannerUrl } : { kind: 'none' };
  // 고친 중인 배너 (null = 그대로)
  const [draft, setDraft] = useState<Banner | null>(null);
  const shown = draft ?? saved;
  const dirty = !!draft && !(draft.kind === 'none' && saved.kind === 'none');
  const drop = () => {
    if (draft?.kind === 'new') URL.revokeObjectURL(draft.url);
    setDraft(null);
  };
  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await setProfileBanner(me.id, draft.kind === 'new' ? { blob: draft.blob, type: draft.type } : null);
      await qc.invalidateQueries({ queryKey: meKey(me.id) });
      void qc.invalidateQueries({ queryKey: ['profile', 'public'] });
      toast(draft.kind === 'new' ? '배너를 저장했어요' : '배너를 지웠어요', 'success');
      drop();
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={cn('transition-opacity', busy && 'pointer-events-none opacity-60')} aria-busy={busy}>
      <BannerField
        banner={shown}
        onChange={(b) => {
          if (draft?.kind === 'new') URL.revokeObjectURL(draft.url);
          setDraft(b);
        }}
      />
      {/* 바꿨을 때만: 저장 · 취소 */}
      <AnimatePresence initial={false}>
        {dirty && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <div className="flex items-center justify-end gap-1.5 pt-2.5">
              <span className="mr-auto text-[12.5px] text-text-subtle">{draft?.kind === 'none' ? '배너를 지우려면 저장을 눌러 주세요' : '바뀐 배너를 저장할까요?'}</span>
              <Button variant="ghost" className="h-8 px-3 text-[13px]" disabled={busy} onClick={drop}>
                취소
              </Button>
              <Button variant="primary" className="h-8 px-3.5 text-[13px]" loading={busy} onClick={() => void save()}>
                저장
              </Button>
            </div>
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── 프로필 사진 ─────────────────────────────────────────────────────────────
function AvatarEditor({ me }: { me: MyProfile }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const open = (f: File | undefined) => f && setFile(f);
  const refresh = () => qc.invalidateQueries({ queryKey: meKey(me.id) });

  const apply = async (r: CropResult) => {
    setBusy(true);
    try {
      await uploadAvatar(me.id, r.blob, r.type);
      await refresh();
      setFile(null);
      toast('프로필 사진을 바꿨어요', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setMenu(false);
    setBusy(true);
    try {
      await resetAvatar();
      await refresh();
      toast(me.googleAvatarUrl ? 'Google 사진으로 되돌렸어요' : '프로필 사진을 지웠어요');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <motion.button
        ref={buttonRef}
        type="button"
        aria-label="프로필 사진 바꾸기"
        aria-haspopup="menu"
        aria-expanded={menu}
        disabled={busy}
        onClick={() => (me.avatarPath ? setMenu((v) => !v) : inputRef.current?.click())}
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
          open(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          'group relative size-24 rounded-full outline-offset-4 transition-shadow duration-200',
          dragOver && 'ring-2 ring-accent ring-offset-4 ring-offset-surface',
        )}
      >
        <Swap id={me.avatarUrl ?? 'none'}>
          <UserAvatar userId={me.id} name={me.displayName} url={me.avatarUrl} className="size-24 text-3xl" />
        </Swap>
        <span
          className={cn(
            'absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white transition-opacity duration-200',
            busy || dragOver ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
          )}
        >
          <Swap id={busy ? 'busy' : 'idle'}>{busy ? <Spinner className="size-6" /> : <Camera className="size-6" />}</Swap>
        </span>
      </motion.button>
      <span className="text-xs text-text-subtle">눌러서 바꾸기 · 끌어다 놓기</span>

      <Menu open={menu} onClose={() => setMenu(false)} anchor={buttonRef} label="프로필 사진" width={220}>
        <MenuItem
          icon={<ImagePlus className="size-4" />}
          onSelect={() => {
            setMenu(false);
            inputRef.current?.click();
          }}
        >
          새 사진 올리기
        </MenuItem>
        <MenuItem icon={<Undo2 className="size-4" />} onSelect={reset}>
          {me.googleAvatarUrl ? 'Google 사진으로 되돌리기' : '사진 지우기'}
        </MenuItem>
      </Menu>

      <ImageCropDialog
        open={!!file}
        file={file}
        onClose={() => !busy && setFile(null)}
        onApply={apply}
        options={{ title: '프로필 사진', shape: 'circle', aspect: 1, outputWidth: 512, quality: 0.9 }}
      />
    </div>
  );
}

// ── 닉네임 · @아이디 ────────────────────────────────────────────────────────
type CheckState = HandleStatus | 'checking' | 'error';

function NameForm({ me }: { me: MyProfile }) {
  const qc = useQueryClient();
  const nameId = useId();
  const handleId = useId();
  const [name, setName] = useState(me.displayName);
  const [handle, setHandle] = useState(me.handle);
  const bioId = useId();
  const savedBio = me.bio ?? '';
  const [bio, setBio] = useState(savedBio);
  const [check, setCheck] = useState<CheckState>('mine');
  const [saving, setSaving] = useState(false);

  // 다른 탭/기기에서 바뀌면 (편집 중이 아닐 때) 따라감
  useEffect(() => setName(me.displayName), [me.displayName]);
  useEffect(() => setHandle(me.handle), [me.handle]);
  useEffect(() => setBio(savedBio), [savedBio]);

  // 아이디: 형식은 바로, 중복은 입력이 멈추면 서버에 확인
  useEffect(() => {
    if (handle === me.handle) return setCheck('mine');
    if (!HANDLE_RE.test(handle)) return setCheck('invalid');
    setCheck('checking');
    const ac = new AbortController();
    const t = window.setTimeout(() => {
      checkHandle(handle, ac.signal)
        .then(setCheck)
        .catch(() => !ac.signal.aborted && setCheck('error'));
    }, 350);
    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [handle, me.handle]);

  const cleanName = normalizeName(name);
  const nameValid = cleanName.length >= 1 && [...cleanName].length <= NAME_MAX;
  const bioLength = [...bio].length;
  const bioLines = bio.split('\n').length;
  const bioValid = bioLength <= BIO_MAX && bioLines <= BIO_LINES;
  const nameDirty = cleanName !== me.displayName || handle !== me.handle;
  const bioDirty = bio.trim() !== savedBio;
  const dirty = nameDirty || bioDirty;
  const handleValid = check === 'ok' || check === 'mine';
  const canSave = dirty && nameValid && handleValid && bioValid && !saving;

  // 이름 · 아이디 · 소개를 한 번에 (바뀐 것만 보냄)
  const save = async () => {
    setSaving(true);
    try {
      if (nameDirty) {
        await updateMyProfile(cleanName, handle);
        qc.setQueryData<MyProfile>(meKey(me.id), (p) => (p ? { ...p, displayName: cleanName, handle } : p));
        setName(cleanName);
      }
      if (bioDirty) {
        const next = await setProfileBio(bio);
        qc.setQueryData<MyProfile>(meKey(me.id), (p) => (p ? { ...p, bio: next } : p));
        setBio(next ?? '');
      }
      void qc.invalidateQueries({ queryKey: ['profile', 'public'] });
      toast('프로필을 저장했어요', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
      if ((e as Error).message.includes('아이디')) setCheck('taken');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex min-w-0 flex-1 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void save();
      }}
    >
      <Field
        id={nameId}
        label="닉네임"
        aside={
          <span className={cn('tabular-nums', [...name].length > NAME_MAX ? 'text-danger' : 'text-text-subtle')}>
            <AnimatedNumber value={[...name].length} />/{NAME_MAX}
          </span>
        }
      >
        <input
          id={nameId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX + 10}
          autoComplete="nickname"
          className="h-10 w-full rounded-lg border border-border-strong bg-bg px-3 text-[15px] outline-none transition-colors focus:border-accent"
        />
      </Field>

      <Field id={handleId} label="아이디" hint={<HandleHint state={check} />}>
        <div className="flex h-10 items-center rounded-lg border border-border-strong bg-bg pl-3 transition-colors focus-within:border-accent">
          <AtSign className="size-4 shrink-0 text-text-subtle" />
          <input
            id={handleId}
            value={handle}
            onChange={(e) => setHandle(normalizeHandle(e.target.value))}
            maxLength={20}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-[15px] outline-none"
          />
        </div>
      </Field>

      <Field
        id={bioId}
        label="소개"
        aside={
          <span className={cn('tabular-nums', bioLength > BIO_MAX ? 'text-danger' : 'text-text-subtle')}>
            <AnimatedNumber value={bioLength} />/{BIO_MAX}
          </span>
        }
        hint={
          <Swap id={bioLines > BIO_LINES ? 'lines' : 'ok'}>
            <span className={cn('flex items-center gap-1', bioLines > BIO_LINES ? 'text-danger' : 'text-text-subtle')}>
              {bioLines > BIO_LINES && <CircleAlert className="size-3.5" />}
              {bioLines > BIO_LINES ? `줄바꿈은 ${BIO_LINES}줄까지예요` : '프로필 이름 아래에 보여요'}
            </span>
          </Swap>
        }
      >
        <textarea
          id={bioId}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (canSave) void save();
            }
          }}
          rows={3}
          maxLength={BIO_MAX + 20}
          placeholder="나를 한두 줄로 소개해 보세요"
          className="block w-full resize-none rounded-lg border border-border-strong bg-bg px-3 py-2 text-[15px] leading-relaxed outline-none transition-colors placeholder:text-text-subtle focus:border-accent"
        />
      </Field>

      <div className="flex justify-end gap-2">
        <motion.div initial={false} animate={{ opacity: dirty ? 1 : 0, x: dirty ? 0 : 8 }} transition={spring.snappy}>
          <Button
            variant="ghost"
            disabled={!dirty || saving}
            tabIndex={dirty ? 0 : -1}
            onClick={() => {
              setName(me.displayName);
              setHandle(me.handle);
              setBio(savedBio);
            }}
          >
            되돌리기
          </Button>
        </motion.div>
        <Button variant="primary" type="submit" disabled={!canSave} loading={saving}>
          저장
        </Button>
      </div>
    </form>
  );
}

function Field({ id, label, aside, hint, children }: { id: string; label: string; aside?: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <span className="text-xs">{aside}</span>
      </div>
      {children}
      {hint && <div className="mt-1.5 min-h-5 text-xs">{hint}</div>}
    </div>
  );
}

const HINTS: Record<CheckState, { tone: 'muted' | 'ok' | 'bad'; text: string }> = {
  mine: { tone: 'muted', text: '영문 소문자, 숫자, 밑줄(_)로 3~20자' },
  checking: { tone: 'muted', text: '확인하는 중…' },
  ok: { tone: 'ok', text: '사용할 수 있는 아이디예요' },
  taken: { tone: 'bad', text: '이미 다른 사람이 쓰고 있어요' },
  reserved: { tone: 'bad', text: '사용할 수 없는 아이디예요' },
  invalid: { tone: 'bad', text: '영문 소문자, 숫자, 밑줄(_)로 3~20자로 입력해 주세요' },
  error: { tone: 'bad', text: '확인하지 못했어요. 잠시 후 다시 시도해 주세요' },
};

function HandleHint({ state }: { state: CheckState }) {
  const h = HINTS[state];
  return (
    <Swap id={state}>
      <span
        aria-live="polite"
        className={cn(
          'flex items-center gap-1',
          h.tone === 'ok' && 'text-success',
          h.tone === 'bad' && 'text-danger',
          h.tone === 'muted' && 'text-text-subtle',
        )}
      >
        {state === 'checking' && <Spinner className="size-3" />}
        {h.tone === 'ok' && <Check className="size-3.5" />}
        {h.tone === 'bad' && <CircleAlert className="size-3.5" />}
        {h.text}
      </span>
    </Swap>
  );
}
