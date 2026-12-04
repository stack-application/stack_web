-- ─────────────────────────────────────────────────────────────────────────────
-- Stack 기본 보안 설정
--
-- 원칙
--   · 새 객체는 기본적으로 아무에게도 열려 있지 않다 → 테이블/함수마다 GRANT 를 명시
--   · public 스키마의 모든 테이블은 생성 즉시 RLS 가 켜진다 (이벤트 트리거)
--   · 내부용 함수/테이블은 private 스키마 (API 에 노출되지 않음)
--   · 모든 함수는 search_path 를 '' 로 고정하고 이름을 스키마까지 적는다
-- ─────────────────────────────────────────────────────────────────────────────

-- 1) private 스키마: API 역할(anon, authenticated)은 접근 불가
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 2) 기본 권한 회수: 앞으로 postgres 가 public 에 만드는 객체는 자동으로 열리지 않음
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema private revoke execute on functions from public, anon, authenticated;

-- 3) public 테이블 생성 시 RLS 자동 활성화 (깜빡 잊어도 데이터가 열리지 않도록)
create or replace function private.enforce_rls()
returns event_trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  obj record;
begin
  for obj in
    select * from pg_event_trigger_ddl_commands()
    where object_type in ('table', 'partitioned table') and schema_name = 'public'
  loop
    execute format('alter table %s enable row level security', obj.object_identity);
  end loop;
end;
$$;

drop event trigger if exists stack_enforce_rls;
create event trigger stack_enforce_rls
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function private.enforce_rls();

-- 4) 공용 트리거: updated_at 자동 갱신
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
