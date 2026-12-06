import { create } from 'zustand';

/**
 * 앱 설치(PWA).
 * - 서비스 워커 등록: 배포본에서만 (개발 서버는 고친 코드가 바로 보이게). 기기 알림을 켤 때도 같은 워커를 씀
 * - 설치 버튼: 브라우저가 설치를 제안할 수 있을 때(beforeinstallprompt) 그 이벤트를 잡아 두었다가 누르면 띄움
 */
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export const useInstall = create<{ prompt: PromptEvent | null; installed: boolean }>(() => ({
  prompt: null,
  installed: typeof window !== 'undefined' && standalone(),
}));

export function startPwa() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useInstall.setState({ prompt: e as PromptEvent });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ prompt: null, installed: true }));
  window.matchMedia('(display-mode: standalone)').addEventListener('change', () => useInstall.setState({ installed: standalone() }));
}

/** 설치 창 띄우기 → 설치했으면 true */
export async function promptInstall() {
  const p = useInstall.getState().prompt;
  if (!p) return false;
  await p.prompt();
  const { outcome } = await p.userChoice;
  useInstall.setState({ prompt: null });
  return outcome === 'accepted';
}

/**
 * 설치 창을 띄울 수 없을 때 어떻게 설치하는지 (설치 안내 창이 기기에 맞춰 보여 줌).
 * - inapp-*: 메신저 · 다른 앱 안에서 열린 화면 → 설치가 안 되므로 기본 브라우저로 열게
 * - ios: 공유 → 홈 화면에 추가 (아이폰 · 아이패드의 모든 브라우저)
 * - android / samsung: 브라우저 메뉴에서
 * - desktop: 주소창 설치 아이콘 · 메뉴 / mac-safari: 파일 → Dock 에 추가
 * - unsupported: 설치를 지원하지 않는 브라우저
 */
export type InstallEnv = 'inapp-kakao' | 'inapp-android' | 'inapp-ios' | 'ios' | 'android' | 'samsung' | 'desktop' | 'mac-safari' | 'unsupported';

export function installEnv(): InstallEnv {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  if (/KAKAOTALK/i.test(ua)) return 'inapp-kakao';
  const inapp = /NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|everytimeApp|DaumApps|Snapchat|Twitter|TikTok|BAND\//i.test(ua);
  if (android && (inapp || /; wv\)/.test(ua))) return 'inapp-android';
  // 아이폰 앱 안 화면은 브라우저 표시(Safari/ · 다른 브라우저 이름)가 없음
  if (ios && (inapp || !/Safari\/|CriOS|FxiOS|EdgiOS/.test(ua))) return 'inapp-ios';
  if (ios) return 'ios';
  if (/SamsungBrowser/.test(ua)) return 'samsung';
  if (android) return 'android';
  if (/Firefox\//.test(ua)) return 'unsupported';
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome\/|Chromium\//.test(ua)) return 'mac-safari';
  return 'desktop';
}

/** 앱 안 화면 → 기본 브라우저로 이 주소 열기 (안 되는 앱이면 아무 일 없음: 안내 · 링크 복사로) */
export function openInBrowser(env: InstallEnv) {
  const url = window.location.href;
  if (env === 'inapp-kakao') window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  else if (env === 'inapp-android') window.location.href = `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;end`;
}
