import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { env } from '@/lib/env';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { ensureMyProfile } from './api';
import { useUserId } from './session';

/** 저장소의 프로필 사진 공개 주소 (파일 이름이 매번 새로우므로 캐시 걱정 없음) */
export function avatarPublicUrl(path: string) {
  return `${env.supabaseUrl}/storage/v1/object/public/avatars/${path}`;
}

/** 프로필 배너 공개 주소 */
export function profileBannerUrl(path: string) {
  return `${env.supabaseUrl}/storage/v1/object/public/profile-banners/${path}`;
}

export interface MyProfile {
  id: string;
  handle: string;
  displayName: string;
  /** 화면에 쓸 프로필 사진 주소 (올린 사진 → 없으면 Google 사진) */
  avatarUrl: string | null;
  /** 직접 올린 사진의 저장 경로 (없으면 Google 사진 사용 중) */
  avatarPath: string | null;
  /** 프로필 배너 (가로로 긴 사진 · GIF 도, 없으면 null) */
  bannerPath: string | null;
  bannerUrl: string | null;
  /** 소개 글 (160자 · 줄바꿈 3번까지, 없으면 null) */
  bio: string | null;
  /** Google 계정 사진 */
  googleAvatarUrl: string | null;
  createdAt: string;
  /** 탈퇴 예정 시각 (null = 정상) */
  deletionScheduledFor: string | null;
  /** 동의한 약관 버전과 시각 (null = 아직 동의 안 함) */
  termsVersion: string | null;
  privacyVersion: string | null;
  agreedAt: string | null;
}

// 컬럼 단위 권한을 쓰므로 * 대신 필요한 컬럼만 명시
const COLUMNS = 'id, handle, display_name, avatar_url, avatar_path, banner_path, bio, created_at, deletion_scheduled_for, terms_version, privacy_version, agreed_at';

type Row = {
  id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  avatar_path: string | null;
  banner_path: string | null;
  bio: string | null;
  created_at: string;
  deletion_scheduled_for: string | null;
  terms_version: string | null;
  privacy_version: string | null;
  agreed_at: string | null;
};

const toProfile = (r: Row): MyProfile => ({
  id: r.id,
  handle: r.handle,
  displayName: r.display_name,
  avatarUrl: r.avatar_path ? avatarPublicUrl(r.avatar_path) : r.avatar_url,
  avatarPath: r.avatar_path,
  bannerPath: r.banner_path,
  bannerUrl: r.banner_path ? profileBannerUrl(r.banner_path) : null,
  bio: r.bio,
  googleAvatarUrl: r.avatar_url,
  createdAt: r.created_at,
  deletionScheduledFor: r.deletion_scheduled_for,
  termsVersion: r.terms_version,
  privacyVersion: r.privacy_version,
  agreedAt: r.agreed_at,
});

async function fetchMe(uid: string): Promise<MyProfile> {
  const read = () => supabase.from('profiles').select(COLUMNS).eq('id', uid).maybeSingle<Row>();
  let { data, error } = await read();
  if (error) throw new Error('계정 정보를 불러오지 못했어요.');
  if (!data) {
    // 가입 트리거보다 먼저 만들어진 계정 등 — 프로필을 보정 생성
    await ensureMyProfile();
    ({ data, error } = await read());
    if (error || !data) throw new Error('계정 정보를 불러오지 못했어요.');
  }
  return toProfile(data);
}

export const meKey = (uid: string | null) => ['me', uid] as const;

/** 내 프로필 (로그인하지 않았으면 data 없음) */
export function useMe() {
  const uid = useUserId();
  return useQuery({
    queryKey: meKey(uid),
    queryFn: () => fetchMe(uid!),
    enabled: !!uid,
    staleTime: 60_000,
  });
}

/** 앱에서 한 번만: 내 프로필 변경을 실시간 구독 (다른 탭/기기의 탈퇴·복구가 즉시 반영) */
export function useMeRealtime() {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    return live(
      `me:${uid}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${uid}` }, () => {
            void qc.invalidateQueries({ queryKey: meKey(uid) });
          }),
      () => void qc.invalidateQueries({ queryKey: meKey(uid) }),
    );
  }, [uid, qc]);
}
