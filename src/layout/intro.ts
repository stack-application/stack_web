import { create } from 'zustand';

/** 앱의 로고 아이콘이 놓인 자리 (로그인 화면에서 날아온 아이콘이 도착하는 곳) */
export interface LogoBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * 로그인(또는 첫 동의) 직후 한 번만: 화면 전체가 부드럽게 나타나는 연출.
 * arm() 으로 예약 → AppShell 이 실제 화면을 처음 그릴 때 재생하고 done().
 */
export const useIntro = create<{
  pending: boolean;
  /** 로고가 놓인 자리. 있으면 앱이 나타나는 동안 로고 타일을 그 자리에 계속 보여 준다 */
  logo: LogoBox | null;
  arm: (logo?: LogoBox) => void;
  done: () => void;
}>()((set) => ({
  pending: false,
  logo: null,
  arm: (logo) => set({ pending: true, logo: logo ?? null }),
  done: () => set({ pending: false, logo: null }),
}));

/** 화면 전체가 나타나는 시간(초) */
export const FADE_DURATION = 0.55;
