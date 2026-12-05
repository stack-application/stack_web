import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUserId } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';
import type { NotificationKind } from './api';

/** 기기 알림 동의 문구의 버전 (문구를 바꾸면 올림 → 다시 켤 때 새 문구로 동의) */
export const PUSH_CONSENT_VERSION = 'push-2026-12-05';
export const PUSH_KINDS: { kind: NotificationKind; label: string; desc: string }[] = [
  { kind: 'comment', label: '내 글의 댓글', desc: '내가 쓴 글에 댓글 · 답글이 달리면' },
  { kind: 'reply', label: '내 댓글의 답글', desc: '내 댓글 아래에 답글이 달리면' },
  { kind: 'mention', label: '나에게 단 답글', desc: '누군가 나를 골라 답하면' },
  { kind: 'post_like', label: '내 글 좋아요', desc: '내가 쓴 글에 좋아요가 눌리면 (여러 명이면 한 번에)' },
  { kind: 'notice', label: '새 공지', desc: '가입한 Stack 에 공지가 올라오면' },
  { kind: 'join_request', label: '가입 신청', desc: '내가 가입을 받는 Stack 에 신청이 오면' },
  { kind: 'join_approved', label: '가입 승인', desc: '내 가입 신청이 승인되면' },
  { kind: 'report', label: '신고 (운영진)', desc: '내가 처리하는 곳에 신고가 들어오면' },
];
const ALL_KINDS = PUSH_KINDS.map((k) => k.kind);

const base = import.meta.env.BASE_URL;
const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

/** 이 브라우저에서 기기 알림을 받을 수 있는지 */
export function pushSupport(): 'ok' | 'unsupported' | 'ios-install' | 'not-ready' {
  if (typeof window === 'undefined') return 'unsupported';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return 'unsupported';
  if (!('PushManager' in window) || !('Notification' in window)) return ios && !standalone ? 'ios-install' : 'unsupported';
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(vapid)) return 'not-ready';
  return 'ok';
}

const toBytes = (b64url: string) => {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

/** 기기 이름 (브랜드 없이 종류만) */
function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return '태블릿';
  if (/Mobi|iPhone|Android/i.test(ua)) return '휴대폰';
  return '컴퓨터';
}

async function registration() {
  const reg = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
  await navigator.serviceWorker.ready;
  return reg;
}

/** 이 기기의 지금 구독 (없으면 null) */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null;
  const reg = await navigator.serviceWorker.getRegistration(base);
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const MESSAGES: Record<string, string> = {
  consent_required: '동의가 필요해요.',
  invalid_subscription: '이 브라우저의 알림 주소를 받을 수 없어요.',
  forbidden: '지금은 알림을 켤 수 없어요.',
};

/** 켜기: 동의를 받은 뒤에만 부른다 → 브라우저 허용 → 구독 → 서버에 동의와 함께 저장 */
export async function enablePush() {
  const support = pushSupport();
  if (support !== 'ok') throw new Error('이 브라우저에서는 기기 알림을 받을 수 없어요.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error(
      perm === 'denied' ? '브라우저에서 이 사이트의 알림이 막혀 있어요. 주소창 옆 사이트 설정에서 알림을 허용해 주세요.' : '알림 허용을 고르지 않았어요.',
    );
  }
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  // 다른 키로 만든 구독이면 새로 (키를 바꾼 경우)
  const key = sub?.options.applicationServerKey;
  if (sub && key && btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== vapid) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(vapid) });
  const j = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: j.endpoint ?? '',
    p_p256dh: j.keys?.p256dh ?? '',
    p_auth: j.keys?.auth ?? '',
    p_device: deviceLabel(),
    p_consent: PUSH_CONSENT_VERSION,
  });
  if (error) {
    await sub.unsubscribe().catch(() => {});
    throw new Error(MESSAGES[error.message] ?? '알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}

/** 끄기: 이 기기 (서버 기록을 지우고 브라우저 구독도 해제) */
export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  const { error } = await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => {});
  if (error) throw new Error('알림을 끄지 못했어요. 잠시 후 다시 시도해 주세요.');
}

/** 다른 기기 끄기 (목록에서) */
export async function removeDevice(id: string) {
  const { error } = await supabase.rpc('remove_push_subscription', { p_endpoint: id });
  if (error) throw new Error('기기를 지우지 못했어요.');
}

/** 로그아웃 전에: 이 기기 알림을 조용히 끔 (같은 기기를 다른 사람이 쓸 수 있어서) */
export async function disablePushQuietly() {
  try {
    await Promise.race([disablePush(), new Promise((r) => setTimeout(r, 2500))]);
  } catch {
    /* 로그아웃은 계속 */
  }
}

export interface PushDevice {
  id: string;
  endpoint: string;
  device: string;
  consentedAt: string;
  lastSentAt: string | null;
}

export const pushKey = ['push'] as const;

/** 내 기기 목록 + 이 기기가 켜져 있는지 */
export function usePushDevices() {
  const uid = useUserId();
  return useQuery({
    queryKey: [...pushKey, 'devices', uid],
    enabled: !!uid,
    queryFn: async () => {
      const [{ data, error }, sub] = await Promise.all([
        supabase
          .from('push_subscriptions')
          .select('id, endpoint, device, consented_at, last_sent_at')
          .order('created_at', { ascending: false })
          .returns<{ id: string; endpoint: string; device: string; consented_at: string; last_sent_at: string | null }[]>(),
        currentSubscription().catch(() => null),
      ]);
      if (error) throw new Error('기기 목록을 불러오지 못했어요.');
      const devices: PushDevice[] = data.map((d) => ({ id: d.id, endpoint: d.endpoint, device: d.device, consentedAt: d.consented_at, lastSentAt: d.last_sent_at }));
      return { devices, thisEndpoint: sub?.endpoint ?? null, thisOn: !!sub && devices.some((d) => d.endpoint === sub.endpoint) };
    },
  });
}

/** 받을 종류 (기기 알림) */
export function usePushKinds() {
  const uid = useUserId();
  return useQuery({
    queryKey: [...pushKey, 'kinds', uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from('notification_prefs').select('push_kinds').maybeSingle<{ push_kinds: NotificationKind[] }>();
      if (error) throw new Error('알림 설정을 불러오지 못했어요.');
      return data?.push_kinds ?? ALL_KINDS;
    },
  });
}

export async function savePushKinds(qc: ReturnType<typeof useQueryClient>, uid: string, kinds: NotificationKind[]) {
  const key = [...pushKey, 'kinds', uid];
  const prev = qc.getQueryData<NotificationKind[]>(key);
  qc.setQueryData(key, kinds);
  const { error } = await supabase.rpc('set_push_kinds', { p_kinds: kinds });
  if (error) {
    qc.setQueryData(key, prev);
    throw new Error('알림 설정을 저장하지 못했어요.');
  }
}
