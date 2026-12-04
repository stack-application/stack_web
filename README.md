# Stack

노션식 에디터 + 디스코드식 실시간 + 네이버 카페식 레이아웃의 커뮤니티. 기획은 [PROJECT.md](PROJECT.md).

## 기술 스택

| 영역 | 사용 |
| --- | --- |
| 프론트엔드 | Vite 8 · React 19 · TypeScript 7 · React Router 8 |
| 스타일 | Tailwind CSS 4 + CSS 변수 테마 (`--c-*`) · Pretendard |
| 인터랙션 | motion (바운스 0 스프링 — `src/lib/motion.ts`) |
| 서버 상태 | TanStack Query (+ Supabase Realtime 으로 갱신) |
| 클라이언트 상태 | zustand |
| 백엔드 | Supabase (Postgres · Auth · Realtime · Storage) |
| 배포 | GitHub Pages (GitHub Actions) |

## 실행

```powershell
npm install
npm run dev        # http://localhost:5173
npm run build      # 타입 검사 + 배포 빌드 (dist/)
npm run preview    # 배포 빌드 미리보기 (CSP 적용 상태)
```

## 환경 변수

- `.env` — 브라우저에 포함되는 **공개 값만** (Supabase URL, publishable 키). 커밋해도 됨.
- `supabase/.env` — DB 연결 문자열. **git 제외.** `supabase/.env.example` 참고.

## 데이터베이스

```powershell
npm run db:status                    # 적용 현황
npm run db:migrate                   # 미적용 마이그레이션 적용
npm run db:migrate -- --new 이름     # 새 마이그레이션 파일 생성
npm run db:audit                     # 보안 점검 (RLS·권한·search_path 등)
```

규칙
- 적용된 마이그레이션 파일은 수정하지 않는다 (체크섬 불일치 시 러너가 중단). 변경은 새 파일로.
- public 테이블은 생성 즉시 RLS 가 자동으로 켜지고, anon/authenticated 에는 기본 권한이 없다 → 테이블마다 `grant` 와 정책을 명시.
- 내부 함수·테이블은 `private` 스키마 (API 비노출). 함수는 `set search_path = ''`.

## 테마

- 기본 테마(라이트/다크)는 삭제 불가, 사용자 테마는 생성·수정·삭제·JSON 내보내기/가져오기 (`src/theme/store.ts`).
- 가져오기 파일은 형식만 검증한다: 정해진 토큰만, 색은 `#RRGGBB(AA)` 형식만 (CSS 주입 차단).

### 색상 규칙 (기본 테마 전용)

규칙은 [src/theme/rules.ts](src/theme/rules.ts) 에 정의되어 있고, `npm run build` 때 `npm run theme:check` 가 먼저 돌아 **어기면 빌드가 실패**한다.
**사용자가 만든/가져온 테마에는 적용하지 않는다** — 어떤 색이든 허용 (커스터마이징의 의미).

다크 모드 — **진하면 안 된다** (어두운 배경 위 고채도 색은 번지고 잘 안 보임)

| 대상 | 규칙 (OKLCH: L 밝기, C 채도) |
| --- | --- |
| 포인트·상태 색 (accent, success, warning, danger) | C ≤ 0.13, L 0.70~0.84, 배경 대비 ≥ 6 |
| 포인트 배경 (accent-soft) | C ≤ 0.05, L 0.22~0.32 |
| 표면 (bg, surface, sidebar) | 거의 무채색 C ≤ 0.015, 순흑 금지 (L ≥ 0.16) |
| 본문 글자 | 순백 금지 (L ≤ 0.93), 배경 대비 12~16 |
| 보조 / 희미한 글자 | 배경 대비 ≥ 6 / ≥ 4.5 |
| 버튼 글자 (on-accent) | 포인트 색 대비 ≥ 4.5 → 밝은 포인트 위엔 어두운 글자 |

라이트 모드 — 표면 무채색(C ≤ 0.015), 글자 대비 본문 ≥ 12 · 보조 ≥ 5.5 · 희미 ≥ 4.5, 포인트·상태 색 대비 ≥ 3.
브랜드 색 `#4169FF` 는 라이트 모드 포인트 색 그대로, 다크 모드에서는 같은 색상각의 `#83A1F3` 로 쓴다.

## 배포 (GitHub Pages)

1. GitHub 저장소에 push (`main` 브랜치)
2. 저장소 Settings → Pages → Source: **GitHub Actions**
3. `.github/workflows/deploy.yml` 이 `/<저장소이름>/` 경로에 맞춰 빌드·배포
4. Supabase 대시보드 → Authentication → URL Configuration
   - Site URL: 배포 주소 (예: `https://<아이디>.github.io/<저장소이름>/`)
   - Redirect URLs: `http://localhost:5173/**`, `http://localhost:4173/**`, `https://<아이디>.github.io/<저장소이름>/**`
5. Supabase 대시보드 → Authentication → Sign In / Providers → **Email 끄기** (Google 만 사용. DB 트리거도 이메일 가입을 막지만 이중으로)
