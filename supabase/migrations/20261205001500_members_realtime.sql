-- ─────────────────────────────────────────────────────────────────────────────
-- 실시간: 내 클래스 · 내 가입 신청 · 초대 링크 변경을 화면에 바로
--   (각 테이블의 보기 정책 그대로 — 내 것 / 참여 관리 권한자만 받음)
-- ─────────────────────────────────────────────────────────────────────────────
alter publication supabase_realtime add table public.stack_member_classes, public.stack_join_requests, public.stack_invites;
