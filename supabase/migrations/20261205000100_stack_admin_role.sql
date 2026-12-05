-- 소속 역할에 운영진(admin) 추가 — 사이드바 "함께 운영하는 Stack" 묶음용.
-- 운영진 임명은 클래스(역할) 단계에서 함수로 제공한다.
alter table public.stack_members drop constraint stack_members_role_check;
alter table public.stack_members add constraint stack_members_role_check check (role in ('owner', 'admin', 'member'));
