/** 빌드 시 주입되는 공개 환경 변수. 누락/형식 오류는 앱 시작 시 바로 드러나게 한다. */
function required(name: keyof ImportMetaEnv): string {
  const v = import.meta.env[name];
  if (typeof v !== 'string' || !v) throw new Error(`환경 변수 ${name} 이(가) 없습니다. .env 를 확인하세요.`);
  return v;
}

const supabaseUrl = required('VITE_SUPABASE_URL');
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl)) throw new Error('VITE_SUPABASE_URL 형식이 올바르지 않습니다.');

const supabaseKey = required('VITE_SUPABASE_PUBLISHABLE_KEY');
// 실수로 secret/service_role 키를 넣는 것을 막는다 — 브라우저 번들은 누구나 볼 수 있음
if (!supabaseKey.startsWith('sb_publishable_')) throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY 에는 publishable 키만 넣을 수 있습니다.');

export const env = { supabaseUrl, supabaseKey } as const;
