# Stack — 작업 규칙

- 사용자에게 하는 설명·보고는 **한국어**로.
- 화면에 보이는 문구에는 내부 기술·서비스 이름(Supabase 등)을 쓰지 않는다. 사용자에게는 모두 "Stack" 으로.
- 기획과 단계 목록은 [PROJECT.md](PROJECT.md). 한 기능씩 만들고 사용자 검토를 받는다. 끝난 단계는 PROJECT.md 에 ✅ 표시.

## 애니메이션
- **모든 변화에는 애니메이션이 있어야 한다.** 화면 전환, 상태 교체(불러오는 중 → 결과, 게스트 → 로그인), 나타남/사라짐, 숫자 변화(굴러가는 숫자) 모두.
- 바운스 없이 쫀득하게: `src/lib/motion.ts` 의 `spring`(bounce 0) 을 쓴다.
- 내용 교체는 `Swap`, 작은 요소의 나타남/사라짐은 `Pop` (`src/components/ui/Swap.tsx`), 숫자는 `AnimatedNumber`, 배지는 `CountBadge`.
- 같은 컴포넌트를 쓰는 화면끼리 이동할 때도 전환이 돌도록 key 로 구분한다 (React 가 재사용하면 애니메이션이 안 돈다).
- 스크롤 초기화 같은 위치 변경은 애니메이션 도중이 아니라 나가는 화면이 다 빠진 뒤에.
- 과한 장식(배경 빛, 파장 같은 효과)은 쓰지 않는다. 정돈되고 디테일하게.

## 색상
- 기본 테마 색은 [src/theme/rules.ts](src/theme/rules.ts) 규칙을 따른다 (README "색상 규칙"). 특히 **다크 모드는 진하면 안 된다**: 포인트·상태 색은 채도 낮고 밝은 톤.
- 규칙은 기본 테마에만 적용. **사용자 커스텀 테마는 어떤 색이든 허용**하고 보정·경고하지 않는다.
- 컴포넌트에 색을 하드코딩하지 말고 테마 토큰(`bg-surface`, `text-accent` 등)만 쓴다. 기본 테마 색을 바꾸면 `src/styles/index.css` 폴백도 같이 바꾸고 `npm run theme:check` 통과 확인.

## 로고
- 로고는 `src/components/StackLogo.tsx` (`StackLogo` 아이콘, `StackWordmark` 가로형, `AnimatedLogo` 쌓이는 애니메이션). 경로는 사용자 제공 로고를 트레이싱한 `brand/logoPaths.ts` — 직접 고치지 않는다.
- 색은 currentColor(글자색) → 다크 모드 밝게, 라이트 모드 어둡게. 배경 타일 없이 쓴다.
- 로고 크기·여백을 바꾸면 로그인 직후 로고가 날아가 앉는 목적지(`AuthCallbackPage` 의 `logoTarget`)도 같이 맞춘다.

## 사진
- 사진을 받는 곳은 공용 자르기 `ImageCropDialog` 를 쓴다 (`src/components/image`). 원형/사각형, 고정/자유 비율, 결과 크기 지정.
- 개발 서버에서 `/dev/crop` 로 자르기를 바로 확인할 수 있다 (배포 빌드에는 없음).

## 레이아웃
- 디스코드식 세로 아이콘 줄(서버 레일) 같은 특정 서비스 레이아웃을 그대로 따라 하지 않는다.
- 일반 화면: 왼쪽에 일반 사이드바 하나 (피드·알림·탐색·내 Stack·프로필).
  - 데스크톱(≥1024): 기본/얇은(아이콘) 모드, 폭 조절(아주 좁히면 얇게), 접기(`Ctrl+\`), 가장자리 잠깐 보기
  - 태블릿(768~1023): 얇은 사이드바 고정
  - 휴대폰(<768): 하단 바텀 내비게이션 + 서랍(Stack 탭)
- Stack 안(`/s/:slug/*`): 사이드바를 통째로 숨기고 **얇은 헤더(나가기 + Stack 이름)만** 둔다. Stack 화면 본문은 사이트 빌더식 위젯 배치 레이아웃이 들어올 자리.

## 로그인 · 계정
- Google 로그인만. 가입 트리거가 이메일/전화 가입을 DB 에서 거부한다.
- 로그인 후 약관 동의 전·탈퇴 대기 중에는 앱 대신 동의/복구 화면만 보인다 (AppShell).
- **앞으로 만드는 테이블의 쓰기(INSERT/UPDATE/DELETE) 정책에는 반드시 `public.is_account_active()` 를 넣는다** (동의 전·탈퇴 대기 계정 차단).
- 약관 문서는 `src/legal/documents.ts`. 내용을 바꾸면 버전을 올린다 → 모든 사용자에게 재동의.
- 저장소 파일 삭제는 SQL 로 하지 않는다 (기록만 지워지고 파일은 남음). `private.enqueue_storage_deletion` 으로 목록에 올리면 pg_cron 이 저장소 API 로 지운다 (Vault 의 `stack_storage_secret_key` 필요).
- 탈퇴: 3일 유예 후 pg_cron 이 완전 삭제. 개인 데이터 테이블은 `profiles`/`auth.users` 에 `on delete cascade` 로 연결해 함께 지워지게 한다.

## 데이터베이스
- 스키마 변경은 항상 새 마이그레이션 (`npm run db:migrate -- --new 이름`). 적용된 파일은 수정 금지.
- public 테이블은 RLS 자동 활성화 + API 역할 기본 권한 없음 → 테이블마다 `grant` 와 정책을 명시. 적용 후 `npm run db:audit`.
- 비밀 값(DB 연결 문자열)은 `supabase/.env` 에만. 브라우저에는 publishable 키만.
