import { createClient } from '@supabase/supabase-js';
import { env } from './env';

/**
 * 브라우저용 Supabase 클라이언트 (publishable 키).
 * 모든 데이터 접근 권한은 DB 의 RLS 정책이 결정한다 — 프론트엔드 검사는 UX 용일 뿐 보안 경계가 아님.
 */
export const supabase = createClient(env.supabaseUrl, env.supabaseKey, {
  auth: {
    flowType: 'pkce', // OAuth 코드 교환 시 PKCE 사용 (토큰이 URL 해시에 노출되지 않음)
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'stack:auth',
  },
  realtime: { params: { eventsPerSecond: 20 } },
});

/** Supabase 연결 상태 확인 (인증 서버 health) */
export async function pingSupabase(signal?: AbortSignal): Promise<number> {
  const started = performance.now();
  const res = await fetch(`${env.supabaseUrl}/auth/v1/health`, {
    headers: { apikey: env.supabaseKey },
    signal,
  });
  if (!res.ok) throw new Error(`서버 응답 오류 (${res.status})`);
  return Math.round(performance.now() - started);
}
