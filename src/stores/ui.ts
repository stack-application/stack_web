import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const SIDEBAR = {
  min: 224,
  max: 380,
  default: 260,
  /** 얇은(아이콘) 사이드바 너비 */
  slim: 68,
  /** 이보다 좁게 끌면 얇은 모드로 전환 */
  slimSnap: 172,
} as const;

const clampWidth = (w: number) => Math.round(Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, w)));

interface SidebarState {
  /** 사이드바 너비 */
  width: number;
  /** 데스크톱에서 사이드바 접힘 */
  collapsed: boolean;
  /** 데스크톱에서 얇은(아이콘) 사이드바 사용 */
  slim: boolean;
  /** Stack 안 사이드바 머리를 간략히 (배너 · 소개 · 숫자를 접고 로고 · 이름 한 줄) */
  compactHeader: boolean;
  setCompactHeader: (v: boolean) => void;
  setSlim: (v: boolean) => void;
  setWidth: (w: number) => void;
  resetWidth: () => void;
  toggleCollapsed: () => void;
  setCollapsed: (v: boolean) => void;
}

export const useSidebar = create<SidebarState>()(
  persist(
    (set) => ({
      width: SIDEBAR.default,
      collapsed: false,
      slim: false,
      compactHeader: false,
      setSlim: (slim) => set({ slim }),
      setCompactHeader: (compactHeader) => set({ compactHeader }),
      setWidth: (w) => set({ width: clampWidth(w) }),
      resetWidth: () => set({ width: SIDEBAR.default }),
      toggleCollapsed: () => set((s) => ({ collapsed: !s.collapsed })),
      setCollapsed: (collapsed) => set({ collapsed }),
    }),
    {
      name: 'stack:sidebar',
      version: 2,
      // 이전 버전 값은 그대로 넘기고, 아래 merge 에서 검증·정리한다
      migrate: (persisted) => persisted as SidebarState,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SidebarState>;
        return {
          ...current,
          width: typeof p.width === 'number' && Number.isFinite(p.width) ? clampWidth(p.width) : SIDEBAR.default,
          collapsed: p.collapsed === true,
          slim: p.slim === true,
          compactHeader: p.compactHeader === true,
        };
      },
    },
  ),
);

/** 모바일/태블릿 서랍 (저장하지 않음) */
export const useDrawer = create<{ open: boolean; setOpen: (v: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/**
 * 데스크톱에서 사이드바가 접혀 있을 때, 가장자리(또는 펼치기 버튼)에 마우스를 대면 잠깐 띄워 보기.
 * 가장자리·버튼·떠 있는 패널 중 어디에도 마우스가 없으면 잠시 후 닫힌다.
 */
let peekTimer: number | undefined;
export const usePeek = create<{ open: boolean; show: () => void; hideSoon: () => void; hide: () => void }>()((set) => ({
  open: false,
  show: () => {
    window.clearTimeout(peekTimer);
    set({ open: true });
  },
  hideSoon: () => {
    window.clearTimeout(peekTimer);
    peekTimer = window.setTimeout(() => set({ open: false }), 300);
  },
  hide: () => {
    window.clearTimeout(peekTimer);
    set({ open: false });
  },
}));

/** Stack 에 들어가기 직전의 앱 화면 경로 — "나가기" 를 누르면 여기로 돌아간다 */
export const useLastAppPath = create<{ path: string; set: (path: string) => void }>()((set) => ({
  path: '/',
  set: (path) => set({ path }),
}));
