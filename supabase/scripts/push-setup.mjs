// 기기 알림(백그라운드) 준비 — 한 번만 실행 (다시 실행해도 있는 키는 그대로 둠)
//   npm run push:setup
//
// · VAPID 키 쌍 · 서버 함수 호출 비밀을 만들어 Vault 에 등록 (stack_vapid_public · stack_vapid_private · stack_push_hook_secret)
// · 공개 키(VAPID public)는 브라우저에서 써야 하므로 .env 의 VITE_VAPID_PUBLIC_KEY 로 적음 (공개되어도 되는 값)
// · 비밀 값은 화면에 출력하지 않는다
import postgres from 'postgres';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL 이 없습니다. supabase/.env 를 확인하세요.');
const sql = postgres(process.env.DATABASE_URL, { ssl: 'require', max: 1, onnotice: () => {} });
const b64url = (buf) => Buffer.from(buf).toString('base64url');

try {
  const have = async (name) => (await sql`select 1 from vault.secrets where name = ${name}`).length > 0;
  const put = (value, name, description) => sql`select vault.create_secret(${value}, ${name}, ${description})`;

  if (!(await have('stack_vapid_private')) || !(await have('stack_vapid_public'))) {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pub = publicKey.export({ format: 'jwk' });
    const priv = privateKey.export({ format: 'jwk' });
    // 공개 키: 0x04 + x + y (65바이트) · 개인 키: d (32바이트)
    const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
    await sql`delete from vault.secrets where name in ('stack_vapid_public', 'stack_vapid_private')`;
    await put(b64url(raw), 'stack_vapid_public', 'Stack: 기기 알림 VAPID 공개 키');
    await put(priv.d, 'stack_vapid_private', 'Stack: 기기 알림 VAPID 개인 키');
    console.log('VAPID 키: 새로 만들어 등록했어요');
  } else console.log('VAPID 키: 이미 있어요 (그대로 둠)');

  if (!(await have('stack_push_hook_secret'))) {
    await put(b64url(randomBytes(32)), 'stack_push_hook_secret', 'Stack: 알림 → 서버 함수 호출 비밀');
    console.log('호출 비밀: 새로 만들어 등록했어요');
  } else console.log('호출 비밀: 이미 있어요 (그대로 둠)');

  // 공개 키를 .env 에 (브라우저용)
  const [{ value }] = await sql`select decrypted_secret as value from vault.decrypted_secrets where name = 'stack_vapid_public' limit 1`;
  const envFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env');
  let env = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  const line = `VITE_VAPID_PUBLIC_KEY=${value}`;
  env = /^VITE_VAPID_PUBLIC_KEY=.*$/m.test(env) ? env.replace(/^VITE_VAPID_PUBLIC_KEY=.*$/m, line) : `${env.replace(/\s*$/, '')}\n${line}\n`;
  writeFileSync(envFile, env);
  console.log('.env 에 VITE_VAPID_PUBLIC_KEY 를 적었어요 (공개 키)');
} finally {
  await sql.end();
}
