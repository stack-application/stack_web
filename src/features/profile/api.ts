import { supabase } from '@/lib/supabase';

const MESSAGES: Record<string, string> = {
  not_authenticated: '로그인이 필요해요.',
  account_inactive: '지금은 프로필을 바꿀 수 없어요.',
  invalid_display_name: '닉네임은 1~40자로 입력해 주세요.',
  invalid_handle: '아이디는 영문 소문자, 숫자, 밑줄(_)로 3~20자예요.',
  handle_reserved: '사용할 수 없는 아이디예요.',
  handle_taken: '이미 다른 사람이 쓰고 있는 아이디예요.',
  invalid_avatar: '사진을 저장하지 못했어요. 다시 시도해 주세요.',
  invalid_banner: '배너를 저장하지 못했어요. 다시 시도해 주세요.',
  invalid_bio: '소개는 160자 · 4줄까지 쓸 수 있어요.',
};
const friendly = (e: { message: string }) =>
  new Error(MESSAGES[e.message] ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');

export type HandleStatus = 'ok' | 'mine' | 'invalid' | 'reserved' | 'taken';

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

export async function checkHandle(handle: string, signal?: AbortSignal): Promise<HandleStatus> {
  const q = supabase.rpc('check_handle', { p_handle: handle });
  const { data, error } = await (signal ? q.abortSignal(signal) : q);
  if (error) throw friendly(error);
  return data as HandleStatus;
}

export async function updateMyProfile(displayName: string, handle: string) {
  const { error } = await supabase.rpc('update_my_profile', { p_display_name: displayName, p_handle: handle });
  if (error) throw friendly(error);
}

/** 소개 글 저장 → 정리된 글 (빈 글이면 null = 지움) */
export async function setProfileBio(bio: string) {
  const { data, error } = await supabase.rpc('set_profile_bio', { p_bio: bio });
  if (error) throw friendly(error);
  return (data as string | null) ?? null;
}

/**
 * 잘라 둔 사진을 올리고 프로필 사진으로 지정. 이전에 올린 사진은 저장소에서 지운다.
 */
export async function uploadAvatar(uid: string, blob: Blob, type: 'image/webp' | 'image/jpeg') {
  const path = `${uid}/${crypto.randomUUID()}.${type === 'image/webp' ? 'webp' : 'jpg'}`;
  const up = await supabase.storage.from('avatars').upload(path, blob, {
    contentType: type,
    cacheControl: '31536000',
    upsert: false,
  });
  if (up.error) throw new Error('사진을 올리지 못했어요. 잠시 후 다시 시도해 주세요.');
  const { data: old, error } = await supabase.rpc('set_my_avatar', { p_path: path });
  if (error) {
    await supabase.storage.from('avatars').remove([path]);
    throw friendly(error);
  }
  if (old) await supabase.storage.from('avatars').remove([old as string]);
}

/** Google 사진으로 되돌리기 (올린 사진은 지움) */
export async function resetAvatar() {
  const { data: old, error } = await supabase.rpc('set_my_avatar', { p_path: null });
  if (error) throw friendly(error);
  if (old) await supabase.storage.from('avatars').remove([old as string]);
}

/** 프로필 배너 바꾸기 (새 사진: 자른 사진 또는 GIF 그대로) · null 이면 지우기. 저장에 실패하면 올린 파일을 지움 */
export async function setProfileBanner(uid: string, banner: { blob: Blob; type: 'image/webp' | 'image/jpeg' | 'image/gif' } | null) {
  let path: string | null = null;
  if (banner) {
    path = `${uid}/${crypto.randomUUID()}.${banner.type === 'image/gif' ? 'gif' : banner.type === 'image/webp' ? 'webp' : 'jpg'}`;
    const up = await supabase.storage.from('profile-banners').upload(path, banner.blob, { contentType: banner.type, cacheControl: '31536000', upsert: false });
    if (up.error) throw new Error('배너를 올리지 못했어요. 8MB 이하 사진인지 확인해 주세요.');
  }
  const { error } = await supabase.rpc('set_profile_banner', { p_path: path });
  if (error) {
    if (path) await supabase.storage.from('profile-banners').remove([path]);
    throw friendly(error);
  }
}
