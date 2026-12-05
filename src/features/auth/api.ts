import { supabase } from '@/lib/supabase';
import { disablePushQuietly } from '@/features/notifications/push';

const NEXT_KEY = 'stack:auth-next';

/** 로그인 후 돌아갈 경로는 앱 내부 경로만 허용 (오픈 리다이렉트 방지) */
export function safeNext(path: unknown): string {
  return typeof path === 'string' &&
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.startsWith('/\\') &&
    !path.startsWith('/auth/') &&
    !path.startsWith('/login') &&
    path.length < 512
    ? path
    : '/';
}

export async function signInWithGoogle(next = '/') {
  // 돌아갈 경로는 URL 이 아니라 이 탭의 sessionStorage 에 보관
  sessionStorage.setItem(NEXT_KEY, safeNext(next));
  const redirectTo = new URL(`${import.meta.env.BASE_URL}auth/callback`, window.location.origin).toString();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw new Error('로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
}

/** 로그인 후 돌아갈 경로 읽기 (지우지 않음) */
export function peekNext(): string {
  return safeNext(sessionStorage.getItem(NEXT_KEY));
}

export function clearNext() {
  sessionStorage.removeItem(NEXT_KEY);
}

export function takeNext(): string {
  const v = peekNext();
  clearNext();
  return v;
}

/** 이 기기에서 로그아웃 */
export async function signOut() {
  // 이 기기 알림을 먼저 끔 (같은 기기를 다른 사람이 쓸 수 있어서)
  await disablePushQuietly();
  await supabase.auth.signOut({ scope: 'local' });
}

const MESSAGES: Record<string, string> = {
  not_authenticated: '로그인이 필요해요.',
  profile_not_found: '계정 정보를 찾을 수 없어요.',
  account_deleted: '복구 기한이 지나 계정이 삭제되었어요.',
  google_required: 'Google 계정으로만 이용할 수 있어요.',
  age_required: '만 14세 이상만 이용할 수 있어요.',
  already_agreed: '이미 동의한 계정이에요.',
};

function friendly(error: { message: string }) {
  return new Error(MESSAGES[error.message] ?? '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
}

/** 탈퇴 요청 → 3일 뒤 삭제 예정 시각 */
export async function requestAccountDeletion(): Promise<string> {
  const { data, error } = await supabase.rpc('request_account_deletion');
  if (error) throw friendly(error);
  return data as string;
}

/** 탈퇴 취소 (계정 복구) */
export async function cancelAccountDeletion(): Promise<void> {
  const { error } = await supabase.rpc('cancel_account_deletion');
  if (error) throw friendly(error);
}

export async function ensureMyProfile(): Promise<void> {
  const { error } = await supabase.rpc('ensure_my_profile');
  if (error) throw friendly(error);
}

/** 약관 동의 */
export async function acceptTerms(termsVersion: string, privacyVersion: string, over14: boolean): Promise<void> {
  const { error } = await supabase.rpc('accept_terms', {
    p_terms_version: termsVersion,
    p_privacy_version: privacyVersion,
    p_over_14: over14,
  });
  if (error) throw friendly(error);
}

/** 처음 동의 단계에서 거부 → 방금 만든 계정 즉시 삭제 후 로그아웃 */
export async function declineTerms(): Promise<void> {
  const { error } = await supabase.rpc('decline_terms');
  if (error) throw friendly(error);
  await signOut();
}
