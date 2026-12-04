import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { queryClient } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';

interface AuthState {
  session: Session | null;
  /** 첫 세션 확인(콜백 코드 교환 포함)이 끝났는지 */
  ready: boolean;
}

export const useAuth = create<AuthState>(() => ({ session: null, ready: false }));

let started = false;

/** 앱 시작 시 한 번: 로그인 상태 변화를 구독 (다른 탭의 로그인/로그아웃도 반영됨) */
export function startAuth() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    // 이 콜백 안에서 다른 supabase 호출을 await 하면 교착될 수 있으므로 상태만 갱신
    const prev = useAuth.getState().session?.user.id;
    useAuth.setState({ session, ready: true });
    if (prev && prev !== session?.user.id) queryClient.removeQueries({ queryKey: ['me'] });
  });
}

export const useSession = () => useAuth((s) => s.session);
export const useUserId = () => useAuth((s) => s.session?.user.id ?? null);
