import { useEffect, useState } from 'react';
import { useUserId } from '@/features/auth/session';
import { checkStackSlug, isValidSlug, updateStack, updateStackDescription, type SlugStatus } from '../api';
import type { StackIcon, StackSummary } from '../types';

export const NAME_MAX = 40;
export const DESC_MAX = 160;

export type Logo =
  { kind: 'keep'; path: string; url: string } | { kind: 'new'; blob: Blob; type: 'image/webp' | 'image/jpeg'; url: string } | { kind: 'letter' };
export type SlugState = SlugStatus | 'mine' | 'checking' | 'error';

/**
 * 기본 정보(로고 · 이름 · 주소) 고치는 중인 값.
 * 설정 화면 전체에서 들고 있어서 다른 메뉴로 갔다 와도 남고, 아래 저장 막대에서 한꺼번에 저장한다.
 */
export function useBasicDraft(stack: StackSummary) {
  const uid = useUserId();
  const initialLogo = (): Logo => (stack.logoPath && stack.icon.url ? { kind: 'keep', path: stack.logoPath, url: stack.icon.url } : { kind: 'letter' });

  const [name, setName] = useState(stack.name);
  const [slug, setSlug] = useState(stack.slug);
  const [color, setColor] = useState(stack.icon.color);
  const [logo, setLogo] = useState<Logo>(initialLogo);
  const [slugStatus, setSlugStatus] = useState<SlugState>('mine');
  const [description, setDescription] = useState(stack.description ?? '');

  // 저장됐거나 다른 운영진이 바꾸면 따라감
  useEffect(() => setName(stack.name), [stack.name]);
  useEffect(() => setColor(stack.icon.color), [stack.icon.color]);
  useEffect(() => setSlug(stack.slug), [stack.slug]);
  useEffect(() => setDescription(stack.description ?? ''), [stack.description]);
  useEffect(
    () => setLogo(stack.logoPath && stack.icon.url ? { kind: 'keep', path: stack.logoPath, url: stack.icon.url } : { kind: 'letter' }),
    [stack.logoPath, stack.icon.url],
  );

  useEffect(() => {
    if (slug === stack.slug) return setSlugStatus('mine');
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
  }, [slug, stack.slug]);

  useEffect(() => () => void (logo.kind === 'new' && URL.revokeObjectURL(logo.url)), [logo]);

  const cleanName = name.replace(/\s+/g, ' ').trim();
  const logoChanged = logo.kind === 'new' || (logo.kind === 'keep' ? logo.path !== stack.logoPath : stack.logoPath !== null);
  const cleanDesc = description.replace(/\s+/g, ' ').trim();
  const descChanged = cleanDesc !== (stack.description ?? '');
  const dirty = cleanName !== stack.name || slug !== stack.slug || color.toUpperCase() !== stack.icon.color.toUpperCase() || logoChanged || descChanged;
  const infoChanged = dirty && (cleanName !== stack.name || slug !== stack.slug || color.toUpperCase() !== stack.icon.color.toUpperCase() || logoChanged);
  const problem = !cleanName
    ? '이름을 입력해 주세요'
    : [...cleanName].length > NAME_MAX
      ? `이름은 ${NAME_MAX}자까지예요`
      : [...cleanDesc].length > DESC_MAX
        ? `소개는 ${DESC_MAX}자까지예요`
      : slugStatus === 'checking'
        ? '주소를 확인하는 중이에요'
        : slugStatus !== 'mine' && slugStatus !== 'ok'
          ? '주소를 확인해 주세요'
          : null;
  const icon: StackIcon = { url: logo.kind === 'letter' ? undefined : logo.url, color };

  return {
    label: '기본 정보',
    name,
    setName,
    slug,
    setSlug,
    description,
    setDescription,
    color,
    setColor,
    logo,
    setLogo,
    slugStatus,
    cleanName,
    icon,
    dirty,
    problem,
    reset: () => {
      setName(stack.name);
      setSlug(stack.slug);
      setColor(stack.icon.color);
      setLogo(initialLogo());
      setDescription(stack.description ?? '');
    },
    /** 저장 → 바뀐 주소 */
    save: async () => {
      const next = infoChanged
        ? await updateStack({
            uid: uid!,
            slug: stack.slug,
            newSlug: slug,
            name: cleanName,
            color: color.slice(0, 7),
            logo: logo.kind === 'letter' ? null : logo.kind === 'keep' ? { keep: logo.path } : { blob: logo.blob, type: logo.type },
          })
        : stack.slug;
      if (descChanged) await updateStackDescription(stack.id, cleanDesc);
      return next;
    },
  };
}

export type BasicDraft = ReturnType<typeof useBasicDraft>;
