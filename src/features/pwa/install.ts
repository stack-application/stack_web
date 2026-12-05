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

/** 아이폰 · 아이패드 사파리: 설치 제안이 없어 공유 → 홈 화면에 추가로 안내 */
export const isIosBrowser = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone();
