// Stack 마이그레이션 러너
//   npm run db:migrate            미적용 마이그레이션을 순서대로 적용 (파일마다 트랜잭션)
//   npm run db:status             적용 현황
//   npm run db:migrate -- --new 이름   새 마이그레이션 파일 생성
//
// 원칙: 이미 적용된 파일은 절대 수정하지 않는다 (체크섬이 다르면 중단). 변경은 항상 새 파일로.
import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const args = process.argv.slice(2);

if (args[0] === '--new') {
  const name = (args[1] ?? '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, '');
  if (!name) throw new Error('사용법: npm run db:migrate -- --new <이름>');
  const ts = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const file = join(dir, `${ts}_${name}.sql`);
  writeFileSync(file, `-- ${name}\n`, { flag: 'wx' });
  console.log('created', file);
  process.exit(0);
}

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL 이 없습니다. supabase/.env 를 확인하세요.');
const sql = postgres(process.env.DATABASE_URL, { ssl: 'require', max: 1, onnotice: () => {} });
const sha = (s) => createHash('sha256').update(s.replace(/\r\n/g, '\n')).digest('hex');

try {
  await sql`create schema if not exists private`;
  await sql`revoke all on schema private from public, anon, authenticated`;
  await sql`create table if not exists private.schema_migrations (
    name text primary key, checksum text not null, applied_at timestamptz not null default now())`;

  const files = readdirSync(dir).filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const applied = new Map((await sql`select name, checksum from private.schema_migrations`).map((r) => [r.name, r.checksum]));

  for (const name of applied.keys())
    if (!files.includes(name)) console.warn(`! DB에는 적용됐지만 파일이 없음: ${name}`);

  let pending = 0;
  for (const name of files) {
    const body = readFileSync(join(dir, name), 'utf8');
    const sum = sha(body);
    if (applied.has(name)) {
      if (applied.get(name) !== sum) throw new Error(`적용된 마이그레이션이 수정되었습니다: ${name}\n→ 파일을 되돌리고 새 마이그레이션으로 변경하세요.`);
      if (args.includes('--status')) console.log(`  ✓ ${name}`);
      continue;
    }
    pending++;
    if (args.includes('--status')) { console.log(`  · ${name} (미적용)`); continue; }
    process.stdout.write(`→ ${name} ... `);
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into private.schema_migrations (name, checksum) values (${name}, ${sum})`;
    });
    console.log('ok');
  }
  // PostgREST 스키마 캐시 갱신
  if (!args.includes('--status') && pending) await sql`notify pgrst, 'reload schema'`;
  console.log(pending ? (args.includes('--status') ? `${pending}개 미적용` : `${pending}개 적용 완료`) : '최신 상태입니다.');
} finally {
  await sql.end();
}
