import { createContext, useContext } from 'react';

/**
 * docked: 고정 · peek: 데스크톱에서 접힌 상태일 때 잠깐 띄움
 * flyout: 태블릿 얇은 사이드바 옆에 띄우는 전체 사이드바 · drawer: 휴대폰 서랍
 */
export type SidebarMode = 'docked' | 'peek' | 'flyout' | 'drawer';

export const SidebarModeContext = createContext<SidebarMode>('docked');
export const useSidebarMode = () => useContext(SidebarModeContext);
