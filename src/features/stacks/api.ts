import { supabase } from '@/lib/supabase';

const MESSAGES: Record<string, string> = {
  not_authenticated: '로그인이 필요해요.',
  invalid_description: '소개는 160자까지, 줄바꿈 없이 써 주세요.',
  account_inactive: '지금은 Stack 을 만들 수 없어요.',
  stack_limit: 'Stack 은 한 사람이 20개까지 만들 수 있어요.',
  invalid_name: '이름은 1~40자로 입력해 주세요.',
  invalid_slug: '주소는 영문 소문자, 숫자, 하이픈(-)으로 3~32자예요.',
  slug_reserved: '사용할 수 없는 주소예요.',
  slug_taken: '이미 다른 Stack 이 쓰고 있는 주소예요.',
  invalid_color: '색을 다시 골라 주세요.',
  invalid_logo: '로고를 저장하지 못했어요. 다시 시도해 주세요.',
  invalid_banner: '배너를 저장하지 못했어요. 다시 시도해 주세요.',
  forbidden: '운영진만 할 수 있어요.',
  stack_not_found: 'Stack 을 찾을 수 없어요.',
  confirm_mismatch: '주소를 정확히 입력해 주세요.',
  stack_pending_deletion: '삭제 예정인 Stack 은 바꿀 수 없어요. 먼저 삭제를 취소해 주세요.',
  deletion_expired: '이미 삭제 기한이 지났어요.',
};

/** 배너 사진: 자른 사진(webp · jpg) 또는 그대로 올리는 GIF */
export type BannerBlob = { blob: Blob; type: 'image/webp' | 'image/jpeg' | 'image/gif' };
/** 배너 GIF 는 자르지 않고 그대로 올리므로 크기만 제한 (저장소 제한과 같게) */
export const BANNER_MAX_BYTES = 8 * 1024 * 1024;
const BANNER_EXT: Record<BannerBlob['type'], string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/gif': 'gif' };

/**
 * 배너 바꾸기 (기본 정보 권한). banner: 새 사진 · null(지우기).
 * 사진은 그 Stack 폴더에 올리고, 저장에 실패하면 올린 파일을 지움
 */
export async function setStackBanner(stackId: string, banner: BannerBlob | null) {
  let path: string | null = null;
  if (banner) {
    path = `${stackId}/${crypto.randomUUID()}.${BANNER_EXT[banner.type]}`;
    const up = await supabase.storage.from('stack-banners').upload(path, banner.blob, { contentType: banner.type, cacheControl: '31536000', upsert: false });
    if (up.error) throw new Error('배너를 올리지 못했어요. 8MB 이하 사진인지 확인해 주세요.');
  }
  const { error } = await supabase.rpc('set_stack_banner', { p_stack: stackId, p_path: path });
  if (error) {
    if (path) await supabase.storage.from('stack-banners').remove([path]);
    throw friendly(error);
  }
}

/** 로고 첫 글자 배경으로 고를 수 있는 색 */
export const STACK_COLORS = ['#83A1F3', '#6ECF9A', '#EDBB6A', '#E88381', '#B69CF0', '#6CC5D9', '#F0A0C8', '#9AA3B2', '#4169FF', '#2B2D33'];

export type LogoBlob = { blob: Blob; type: 'image/webp' | 'image/jpeg' };

/** 로고 사진 올리기 → 저장 경로 */
async function uploadLogo(uid: string, logo: LogoBlob): Promise<string> {
  const path = `${uid}/${crypto.randomUUID()}.${logo.type === 'image/webp' ? 'webp' : 'jpg'}`;
  const up = await supabase.storage.from('stack-logos').upload(path, logo.blob, { contentType: logo.type, cacheControl: '31536000', upsert: false });
  if (up.error) throw new Error('로고를 올리지 못했어요. 잠시 후 다시 시도해 주세요.');
  return path;
}
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '만들지 못했어요. 잠시 후 다시 시도해 주세요.');

export type SlugStatus = 'ok' | 'invalid' | 'reserved' | 'taken';

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
export const isValidSlug = (s: string) => SLUG_RE.test(s) && !s.includes('--');

/** 이름에서 주소 추천 (영문·숫자만 남김. 한글 이름이면 빈 값) */
export function suggestSlug(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
}

export async function checkStackSlug(slug: string, signal?: AbortSignal): Promise<SlugStatus> {
  const q = supabase.rpc('check_stack_slug', { p_slug: slug });
  const { data, error } = await (signal ? q.abortSignal(signal) : q);
  if (error) throw friendly(error);
  return data as SlugStatus;
}

/** 로고(선택) 올리고 Stack 만들기 → 만들어진 주소 */
export async function createStack(input: {
  uid: string;
  slug: string;
  name: string;
  color: string;
  logo: { blob: Blob; type: 'image/webp' | 'image/jpeg' } | null;
}): Promise<string> {
  const path = input.logo ? await uploadLogo(input.uid, input.logo) : null;
  const { data, error } = await supabase.rpc('create_stack', { p_slug: input.slug, p_name: input.name, p_logo_path: path, p_logo_color: input.color });
  if (error) {
    if (path) await supabase.storage.from('stack-logos').remove([path]);
    throw friendly(error);
  }
  return data as string;
}

/**
 * Stack 기본 정보 수정 (운영진). logo:
 *  - { keep: 현재 경로 } 그대로 · { blob } 새 사진 · null 첫 글자로
 * → 바뀐 주소
 */
export async function updateStack(input: {
  uid: string;
  slug: string;
  newSlug: string;
  name: string;
  color: string;
  logo: { keep: string } | LogoBlob | null;
}): Promise<string> {
  let path: string | null = null;
  let uploaded = false;
  if (input.logo && 'keep' in input.logo) path = input.logo.keep;
  else if (input.logo) {
    path = await uploadLogo(input.uid, input.logo);
    uploaded = true;
  }
  const { data, error } = await supabase.rpc('update_stack', {
    p_slug: input.slug,
    p_new_slug: input.newSlug,
    p_name: input.name,
    p_logo_path: path,
    p_logo_color: input.color,
  });
  if (error) {
    if (uploaded && path) await supabase.storage.from('stack-logos').remove([path]);
    throw friendly(error);
  }
  return data as string;
}

/** 소개 (탐색에 보임, 160자까지 · 비우면 없음) */
export async function updateStackDescription(stackId: string, description: string) {
  const { error } = await supabase.rpc('update_stack_description', { p_stack: stackId, p_description: description });
  if (error) throw friendly(error);
}

/** Stack 삭제 요청 (소유자). confirm = 주소 다시 입력 → 3일 뒤 완전 삭제 시각 */
export async function deleteStack(slug: string, confirm: string): Promise<string> {
  const { data, error } = await supabase.rpc('delete_stack', { p_slug: slug, p_confirm: confirm });
  if (error) throw friendly(error);
  return data as string;
}

/** 삭제 취소 (소유자, 유예 중에만) */
export async function cancelStackDeletion(slug: string) {
  const { error } = await supabase.rpc('cancel_stack_deletion', { p_slug: slug });
  if (error) throw friendly(error);
}
