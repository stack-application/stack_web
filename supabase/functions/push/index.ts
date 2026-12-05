// 기기 알림 보내기 (서버 함수)
//   알림이 생기면 DB 트리거가 pg_net 으로 { id } 를 보냄 (헤더 x-stack-push = Vault 의 호출 비밀)
//   → push_job 으로 내용 · 기기 · VAPID 키를 받아 Web Push 로 보내고 → push_done 으로 결과를 알림
//   비밀 값은 모두 Vault 에 (이 파일 · 함수 설정에는 없음). 호출 비밀이 틀리면 push_job 이 거절함
//   보낼 내용(payload)은 push_job 이 만든 그대로 보냄 → 문구 · 모양은 DB 에서 바꿈 (이 함수는 다시 배포할 필요 없음)
//
//   "읽음으로 표시": 서비스 워커가 { read: { id, token } } 를 보냄 (로그인 정보 없음) → push_mark_read 가 서명을 확인
//
// 배포: npx supabase functions deploy push --project-ref <ref> --no-verify-jwt --use-api
//   (호출 비밀로 확인하므로 JWT 검사는 끔)
import webpush from 'npm:web-push@3.6.7';

type Job = {
  vapid_public: string | null;
  vapid_private: string | null;
  subject: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  payload?: Record<string, unknown>;
  subs: { endpoint: string; p256dh: string; auth: string }[];
};

const url = Deno.env.get('SUPABASE_URL')!;
// 새 secret key 가 있으면 그것을, 없으면 service_role 키
const secretKey = (() => {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (keys.default) return keys.default;
  } catch {
    /* 없음 */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
})();

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: secretKey,
      ...(secretKey.startsWith('eyJ') ? { Authorization: `Bearer ${secretKey}` } : {}),
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  return (await res.json()) as T;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  let body: { id?: unknown; read?: { id?: unknown; token?: unknown } };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);

  // 알림의 "읽음으로 표시" 버튼 (서명으로만 확인)
  if (body.read) {
    const { id, token } = body.read;
    if (!isId(id) || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return new Response('bad request', { status: 400 });
    try {
      await rpc('push_mark_read', { p_id: id, p_token: token });
      return new Response('ok');
    } catch {
      return new Response('forbidden', { status: 403 });
    }
  }

  const secret = req.headers.get('x-stack-push');
  if (!secret) return new Response('forbidden', { status: 403 });
  const id = body.id;
  if (!isId(id)) return new Response('bad request', { status: 400 });

  let job: Job | null;
  try {
    job = await rpc<Job | null>('push_job', { p_secret: secret, p_id: id });
  } catch {
    // 비밀이 틀렸거나 DB 오류
    return new Response('forbidden', { status: 403 });
  }
  if (!job || !job.subs.length || !job.vapid_public || !job.vapid_private) return new Response('skip');

  webpush.setVapidDetails(job.subject, job.vapid_public, job.vapid_private);
  const payload = JSON.stringify(job.payload ?? { title: job.title, body: job.body, url: job.url, tag: job.tag });
  const sent: string[] = [];
  const failed: string[] = [];
  const gone: string[] = [];
  await Promise.all(
    job.subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          TTL: 60 * 60,
          urgency: 'normal',
          timeout: 8000,
        });
        sent.push(s.endpoint);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404 · 410: 기기가 알림을 끔 / 구독이 사라짐 → 지움
        (status === 404 || status === 410 ? gone : failed).push(s.endpoint);
      }
    }),
  );
  try {
    await rpc('push_done', { p_secret: secret, p_sent: sent, p_failed: failed, p_gone: gone });
  } catch {
    /* 결과 기록 실패는 다음에 다시 */
  }
  return new Response(JSON.stringify({ sent: sent.length, failed: failed.length, gone: gone.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
