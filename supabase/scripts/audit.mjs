// 보안 점검: npm run db:audit
// 하나라도 걸리면 exit code 1 → CI/배포 전에 돌려서 막을 수 있음.
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL, { ssl: 'require', max: 1 });
const problems = [];
const check = (label, rows, fmt) => rows.forEach((r) => problems.push(`[${label}] ${fmt(r)}`));

try {
  check('RLS 꺼짐', await sql`
    select c.oid::regclass::text t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity`, (r) => r.t);

  check('RLS는 켜졌지만 정책 없음(의도적이면 무시)', await sql`
    select c.oid::regclass::text t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)`, (r) => r.t);

  check('SECURITY DEFINER 함수에 search_path 고정 안 됨', await sql`
    select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public','private') and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`, (r) => r.f);

  check('anon 에게 쓰기 권한', await sql`
    select table_name t, string_agg(privilege_type, ',') p from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'anon' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
    group by 1`, (r) => `${r.t} (${r.p})`);

  check('private 스키마가 API 역할에 노출됨', await sql`
    select r from unnest(array['anon','authenticated']) r where has_schema_privilege(r, 'private', 'USAGE')`, (r) => r.r);

  check('뷰가 security_invoker 아님 (RLS 우회 가능)', await sql`
    select c.oid::regclass::text v from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
      and not coalesce('security_invoker=true' = any(c.reloptions) or 'security_invoker=on' = any(c.reloptions), false)`, (r) => r.v);

  if (problems.length) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  } else console.log('보안 점검 통과 ✓');
} finally {
  await sql.end();
}
