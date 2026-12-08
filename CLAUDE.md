# Stack — 작업 규칙

- 사용자에게 하는 설명·보고는 **한국어**로.
- 화면에 보이는 문구에는 내부 기술·서비스 이름(Supabase 등)을 쓰지 않는다. 사용자에게는 모두 "Stack" 으로.
- **화면 문구에 다른 서비스 이름(디스코드·노션·네이버 카페 등)을 절대 쓰지 않는다.** "○○처럼" 같은 비교도 금지. 기능은 그 자체로 설명한다.
- 기획과 단계 목록은 [PROJECT.md](PROJECT.md). 한 기능씩 만들고 사용자 검토를 받는다. 끝난 단계는 PROJECT.md 에 ✅ 표시.

## 애니메이션
- **모든 변화에는 애니메이션이 있어야 한다.** 화면 전환, 상태 교체(불러오는 중 → 결과, 게스트 → 로그인), 나타남/사라짐, 숫자 변화(굴러가는 숫자) 모두.
- 바운스 없이 쫀득하게: `src/lib/motion.ts` 의 `spring`(bounce 0) 을 쓴다.
- 내용 교체는 `Swap`, 작은 요소의 나타남/사라짐은 `Pop` (`src/components/ui/Swap.tsx`), 숫자는 `AnimatedNumber`, 배지는 `CountBadge`.
- 목록처럼 높이가 바뀌는 영역은 `AutoHeight` 로 감싼다 (높이가 움직이는 동안에만 넘침을 가려서 평소엔 테두리·글자가 잘리지 않음).
- 버튼에 붙는 팝업은 `useAnchoredPosition` 으로 위치를 잡는다 (공간 없으면 자동으로 위로 뒤집힘). 색 고르기는 `ColorPicker`.
- 같은 컴포넌트를 쓰는 화면끼리 이동할 때도 전환이 돌도록 key 로 구분한다 (React 가 재사용하면 애니메이션이 안 돈다).
- 스크롤 초기화 같은 위치 변경은 애니메이션 도중이 아니라 나가는 화면이 다 빠진 뒤에.
- 본문 스크롤은 페이지마다 따로 (`src/layout/scrollMemory.ts`): 새 페이지는 맨 위, 뒤로 · 앞으로 가면 보던 자리. 같은 페이지 안에서 주소만 바뀌는 것(?board= · 설정 탭 · 대화)은 그대로. 구역 상자에는 `data-area`.
- **실시간 구독은 `live()`** (`src/lib/realtime.ts`): 끊겼다 다시 붙으면 그 구독이 맡은 내용을 새로 불러오고(놓친 변경), 오류로 끊기면 다시 연결. `supabase.channel(...).subscribe()` 를 직접 쓰지 않는다 (입력 중 표시 같은 방송 채널만 예외). 실시간으로만 이어 붙이는 캐시(`staleTime: Infinity`)는 화면에 돌아올 때도 새로.
- 과한 장식(배경 빛, 파장 같은 효과)은 쓰지 않는다. 정돈되고 디테일하게.
- **성능(휴대폰 프레임)**: 흐림(`filter: blur`)으로 나타나는 애니메이션은 끝에 `transitionEnd: { filter: 'none' }` 를 꼭 붙인다 (`blur(0px)` 이 남으면 화면 전체가 스크롤마다 필터를 거쳐 그려짐). 스크롤 · 포인터 이동처럼 매 프레임 오는 이벤트에서는 React 상태를 바꾸지 말고 DOM 에 바로 (`ScrollArea` 막대 참고).
  - 화면 전체 · 큰 영역 전환(`PageTransition` · AppShell · `Swap`)은 `x`/`y`/`scale` 대신 `transform` 글자로 (브라우저 합성에서 돌아 새 화면을 그리느라 바빠도 안 끊김), 끝에 `transitionEnd: { transform: 'none' }`. 화면 전체에는 흐림을 쓰지 않는다.
  - `backdrop-blur` 는 뒤로 내용이 지나가지 않는 바(헤더 · 바텀 내비)나 스크롤 위 고정 머리 줄에 쓰지 않는다 (불투명 `bg-bg`).
  - 계속 도는 꾸밈 애니메이션은 `transform` · `opacity` 만 (바탕 흐름은 큰 가상 요소를 `look-slide` 로 미끄러뜨림, svg 에 직접 말고 감싼 span 에). `background-position` · 사용자 속성 애니메이션 금지. 글자 색 흐름(background-clip: text)처럼 어쩔 수 없는 것은 `pauseOffscreen` (`features/looks/offscreen.ts`) 으로 화면 밖에서 멈춤.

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
  - **상단 헤더는 휴대폰에만** (`TopBar`: Stack 로고 · 검색, 페이지 이름은 넣지 않음). 데스크톱 · 태블릿은 헤더 없음 — 사이드바를 접으면 본문 왼쪽 위에 펼치기 버튼(`SidebarExpandButton`).
  - 데스크톱(≥1024): 기본/얇은(아이콘) 모드, 폭 조절(아주 좁히면 얇게), 접기(`Ctrl+\`), 가장자리 잠깐 보기
  - 태블릿(768~1023): 얇은 사이드바 고정
  - 휴대폰(<768): 하단 바텀 내비게이션 + 서랍(Stack 탭)
- Stack 안(`/s/:slug/*`): **같은 사이드바**를 쓰고 내용만 Stack 메뉴로 바뀐다 (`src/layout/sidebar/StackPanel.tsx`) — 나가기 · 배너 · 로고 · 설정 · 가입 · 글쓰기 · 기본 항목(전체 글 · 인기 글 · 내가 쓴 글 · 댓글 단 글) · 게시판. 글 검색은 사이드바가 아니라 글 목록 머리의 검색 버튼(그 게시판 · 메뉴 안에서 찾기, 다른 곳으로 가면 풀림). 이름표는 '간략히 보기'(위 줄 버튼, `useSidebar.compactHeader` 로 기억)로 배너 · 소개 · 숫자 · 큰 글쓰기를 접고 로고 · 이름 한 줄 + 글쓰기 아이콘. 설정 화면에서는 게시판 대신 설정 메뉴. **Stack 안 헤더는 휴대폰에만** (`StackTopBar`: 나가기 · 로고 · 이름 · 지금 보는 곳 · 오른쪽 햄버거 = 서랍). 데스크톱 · 태블릿은 헤더 없음. 반응형(얇게 · 접기 · 서랍 · 바텀 내비)은 일반 화면과 같다.
- Stack 첫 화면은 **정해진 배치** (편집 모드 없음): 본문은 글 목록 하나 (상자 없이, 내려가면 이어서). 부품 구성 · 연결은 `src/features/stacks/home/parts.ts`.
- Stack 만들기(`/new`) 같은 집중 화면: 사이드바 · 바텀 내비를 숨기고 얇은 헤더만 (AppShell 의 focus).
- 사이드바 Stack 목록은 내 Stack(owner) / 함께 운영하는 Stack(admin) / 가입한 Stack(member) 으로 나눈다. 검색은 팝업(`SearchPalette`, Ctrl+K).
- Stack 탈퇴: Stack 사이드바 맨 위 줄 '⋯'(신고 · 멤버면 'Stack 탈퇴하기') → `LeaveStackDialog` (`leave_stack`, 주인은 못 함). 맨 위 '나가기'(←)는 Stack 화면에서 돌아가는 것.
- 브라우저 탭 제목: 화면마다 `usePageTitle('알림')` → '알림 - Stack', Stack 안은 `useStackTitle(stack.name, '자유게시판')` → '자유게시판 · Stack 이름 - Stack' (`src/hooks/usePageTitle.ts`, 안쪽 · 새로 들어온 화면이 이김). **새 화면을 만들면 제목도 같이.**

## 로그인 · 계정
- Google 로그인만. 가입 트리거가 이메일/전화 가입을 DB 에서 거부한다.
- 로그인 후 약관 동의 전·탈퇴 대기 중에는 앱 대신 동의/복구 화면만 보인다 (AppShell).
- **앞으로 만드는 테이블의 쓰기(INSERT/UPDATE/DELETE) 정책에는 반드시 `public.is_account_active()` 를 넣는다** (동의 전·탈퇴 대기 계정 차단).
- Stack 관리 기능은 역할(owner/admin)이 아니라 **권한**으로 검사한다: DB 는 `public.has_stack_permission(stack, '권한')`, 화면은 `useMyStatus` 의 permissions. 권한 종류는 `private.stack_permission_keys()` 와 `src/features/stacks/members/api.ts` 의 PERMISSIONS 를 같이 늘린다. 클래스는 디스코드 역할처럼 위계(position)가 있고, 운영진이 아닌 관리자는 자기 최고 클래스보다 낮은 것만 · 자기가 가진 권한만 다룬다.
- 게시판은 Stack 설정에서 관리(`stack_board_groups` · `stack_boards`). **게시판 페이지는 없다 — 게시판 · 글은 Stack 첫 화면(사이드바 게시판 목록 · 본문 글 목록)으로만 본다.** 부품끼리 주고받기(고른 게시판 · 검색어)는 `src/features/widgets/links.ts`. 글 · 댓글을 만들 때: 게시판을 지우면 함께 지워지게 `on delete cascade`, 읽기는 `public.can_read_board`, 쓰기는 `public.can_write_board` 를 정책 · 함수에서 쓴다.
- 약관 문서는 `src/legal/documents.ts`. 내용을 바꾸면 버전을 올린다 → 모든 사용자에게 재동의.
- 글 · 댓글 사진 · 파일(`post-media` · `post-files`)은 하루에 한 번 `private.cleanup_unused_post_media` 가 정리: 하루 지난 것 중 어디에도 주소가 없는 것만. **글 사진 · 파일 주소를 담는 새 테이블 · 열을 만들면 이 함수의 찾는 목록에도 넣는다** (안 넣으면 그 사진이 지워짐).
- 저장소 파일 삭제는 SQL 로 하지 않는다 (기록만 지워지고 파일은 남음). `private.enqueue_storage_deletion` 으로 목록에 올리면 pg_cron 이 저장소 API 로 지운다 (Vault 의 `stack_storage_secret_key` 필요).
- 탈퇴: 3일 유예 후 pg_cron 이 완전 삭제. 개인 데이터 테이블은 `profiles`/`auth.users` 에 `on delete cascade` 로 연결해 함께 지워지게 한다.
- Stack 삭제도 3일 유예 (`stacks.deletion_scheduled_for`, `delete_stack` → `cancel_stack_deletion`). 유예 중에는 수정 불가·검색 제외, 앞으로 만드는 쓰기(가입·글쓰기 등)도 유예 중인 Stack 이면 막는다.

## 글 · 홈
- 글 에디터는 `src/features/posts/editor` (`PostEditor` 쓰기 · `PostContent` 보기 — 같은 `baseExtensions` 를 써야 똑같이 보임). 블록 손잡이 `BlockHandle`: 끌면 실시간으로 따라오고 다른 블록이 비켜 줌, 누르면 블록 메뉴. 끄는 동안 글 내용 DOM 의 속성은 건드리지 않고 Web Animations 로만 움직인다 (에디터가 다시 그리지 않게).
- 여러 블록 고르기 (`editor/blockPick.ts`): 고른 범위가 맨 위 블록 2개 이상에 걸치면 각 블록에 `.block-picked` 바탕. 그 블록의 손잡이나 서식 도구의 '블록 N개' 버튼 → 같은 블록 메뉴가 고른 블록 전부에 (바꾸기 · 정렬 · 콜아웃 색 · 복제 · 위아래로 · 삭제). 블록 메뉴에 새 설정을 넣으면 여러 블록일 때도 같이.
- 보기 전에는 `sanitizeDoc` (우리 저장소 사진 · 허용한 링크만). 새 블록에 주소가 들어가면 여기도 같이 거른다.
- 공용 블록(링크 카드 · 콜아웃 · 토글 · 배너 · 버튼)은 `src/features/posts/editor/blocks`, 홈 전용(새 글)은 `src/features/home/blocks`.
- 글자 색 · 배경 색 · 정렬은 정해진 값만 (`editor/colors.ts`, CSS 변수 `--pc-*` · `--pb-*` 로 테마 따라 바뀜). 그대로 style 로 들어가므로 `sanitizeDoc` 이 목록 밖 값은 지운다.
- 글쓰기 `/s/:slug/write?board=` · 고치기 `/write/:postId` · 글 보기 `/s/:slug/p/:postId`. 쓰는 동안 임시 저장(`stack_post_drafts`).
- Stack 홈: `stack_homes` · `save_stack_home` · 권한 `manage_home`. 홈 블록(배너 · 새 글 · 버튼)은 `src/features/home/blocks` — 글 에디터에 `extensions` · `slashItems` 로 더해서 쓴다. 홈이 있으면 사이드바 맨 위 "홈" 이 처음 고른 항목.
- 사이드바에서 게시판을 고르면(`useSignals.setBoard`) 글 화면에 있어도 목록으로 돌아간다 (`StackPickNavigator`). 사용자가 고른 게 아닌 기본값 맞추기는 `setBoardQuiet`.
- 고른 게시판은 주소와 맞물림 (`StackPickNavigator` → `PickSync`): 게시판 `?board=게시판주소`, 기본 항목 `?view=all|popular|mine|commented|home`, 처음 항목(홈 · 전체 글)은 붙이지 않음.
- 링크 미리보기: 기본은 `index.html` 의 og 태그 + `public/og.png`. Stack · 글마다는 배포 때 `scripts/prerender-meta.mjs` 가 공개된 것만 `dist/s/<주소>.html` · `dist/s/<주소>/p/<id>.html` 로 만듦 (미리보기에 보이는 값이 바뀌면 트리거가 `private.preview_state` 버전을 올리고, pg_cron 이 1분마다 확인해 GitHub 에 배포 요청 — 최소 5분 간격, 토큰은 Vault `stack_github_dispatch_token` · `npm run preview:setup`. 미리보기에 새 값을 보이게 하면 트리거도 같이). index.html 의 og 태그 이름을 바꾸면 스크립트도 같이.
- **모든 세로 스크롤은 `ScrollArea`** (본문 `#main` · 사이드바 · 대화상자 · 메뉴 · 고르기 목록). 기본 스크롤바를 숨기고 막대를 겹쳐 그려서 스크롤이 생겨도 폭이 그대로. 새로 스크롤 영역을 만들 때 `overflow-y-auto` 를 직접 쓰지 말 것. 가로 스크롤 줄은 `no-scrollbar`.
- 말머리: 게시판마다 `stack_boards.prefixes` (이름 · 아이콘(아이콘/이모지) · 색, 최대 20) · `prefix_required`, 게시판 설정에서 함께 저장. 글은 `prefix_id` 만 가짐 → 표시는 `PrefixChip` + `findPrefix` (지워진 말머리는 안 보임).
- `AutoHeight` 는 한 번에 바뀐 높이만 애니메이션, 안쪽이 움직이며 계속 바뀌는 높이는 바로 따라감 (안쪽 펼치기를 늦게 쫓아가며 답답해지지 않게).
- 댓글: `stack_comments` · `add_comment` · `edit_comment` · `delete_comment` (`src/features/comments`). 맨 위 댓글 30개씩(등록순 · 최신순 · 인기순 정렬은 서버) + 그 답글, 내려가면 이어서(`useComments` 무한 불러오기). 답글은 한 단계(맨 위 댓글 아래), 답글에 답하면 `reply_to` 로 "@이름". 답글이 달린 댓글을 지우면 "지워진 댓글" 로 남음. 글 · 답글 수는 트리거가 맞춤.
- 댓글 쓰기는 같은 에디터의 `variant="comment"` (글 · 목록 · 인용 · 코드 · 사진 · 기본 서식 · 링크만, `COMMENT_NODES`/`COMMENT_MARKS`). 한 화면에 에디터가 여럿이라 '/' 메뉴 · 사진 고르기는 에디터마다 따로.
- 보기는 쓴 그대로 (빈 줄도 의도일 수 있어서 자르지 않음). 끝에 빈 줄을 붙이는 trailingNode 는 쓸 때만.

## 데이터베이스
- 스키마 변경은 항상 새 마이그레이션 (`npm run db:migrate -- --new 이름`). 적용된 파일은 수정 금지.
- public 테이블은 RLS 자동 활성화 + API 역할 기본 권한 없음 → 테이블마다 `grant` 와 정책을 명시. 적용 후 `npm run db:audit`.
- 비밀 값(DB 연결 문자열)은 `supabase/.env` 에만. 브라우저에는 publishable 키만.

## 글 좋아요 · 공지 · 보기 형태 · 사진
- 글 좋아요: `stack_post_likes` · `toggle_post_like` (내 것만 보임, 개수는 트리거). 공지: `set_post_notice` (manage_boards) → 게시판 · 전체 글 맨 위 고정 (`useNotices`, 일반 목록에서는 빠짐).
- 공지는 게시판 보기 형태를 따름 (갤러리 · 피드 · 카드 · 목록은 같은 모양으로 맨 위, 표는 공지 줄 상자 — 머리 줄이 두 번 안 나오게). 글 공유 `ShareButton` (글 머리 아이콘 · 아래 알약): 링크 복사, 손가락 기기는 기기 공유 창.
- 게시판 보기 형태(`stack_boards.layout`): list → 표/목록, gallery → 대표 사진 바둑판, feed → 앞부분 카드. 대표 사진은 `stack_posts.thumb_path` (첫 우리 저장소 사진, 트리거가 채움).
- 글 · 댓글 사진은 올릴 때 가로 · 세로 크기(`width` · `height` 속성)도 저장 → 받기 전에 비율대로 자리를 잡아 아래 글이 밀리지 않음 (`sanitizeDoc` 이 알맞은 숫자만 남김). 사진을 넣는 새 기능도 크기를 같이 넣는다.
- 사진 크기: 쓸 때 사진을 고르면 양옆 손잡이를 끌어서 (`ImageResize`, 글 · 홈 · 환영 메시지). 글 칸 폭의 % 로 `size` 속성(10~99, 없으면 원래 크기) → `style="width: N%"`. `sanitizeDoc` 이 정수만 남김. 손잡이를 두 번 누르면 원래 크기, 가운데 정렬이면 양쪽으로 함께.
- 파일 블록 `file` (`editor/blocks/FileBlock.tsx` · `features/posts/files.ts`): 글 · 홈 · 메시지에만 (**댓글은 사진만** — `PostEditor`/`PostContent` 의 `files`, 메시지는 `MESSAGE_NODES` · `MESSAGE_SLASH_ITEMS`). 버킷 `post-files` `<stack>/<uid>/<uuid>.<확장자>` · `message-files` `<uid>/<uuid>.<확장자>`, 25MB, 정해진 확장자만 (저장소 정책 · `files.ts` TYPES · `enqueue_storage_deletion` 정규식 같이). 원래 이름은 블록 속성, 내려받기는 `?download=이름`. 올리기는 사진이면 사진 블록, 아니면 파일 블록. 메시지 보내기는 파일 주소도 보낸 사람 폴더인지 확인.
- 글 · 댓글 사진은 누르면 `Lightbox` (`src/components/image`) — 제자리에서 커지고 돌아감. 크게 볼 사진은 `img[data-zoomable]` (Image 확장 HTMLAttributes).
- 블록 손잡이: 마우스는 `DragHandle`(올리면 보임), 손가락 기기(`pointer: coarse`)는 커서가 있는 블록 옆 `TouchGrip`. 에디터 왼쪽 여백은 손가락 기기에서 화면 여백만큼.
- 손가락 기기 글쓰기 도구 `MobileToolbar` (글 · 홈 · 환영 메시지, 댓글 · 메시지는 없음): 에디터에 포커스가 있는 동안 키보드 바로 위 (`visualViewport` 로 DOM 에 바로). '+' = '/' 메뉴와 같은 블록 목록, 사진 · 갤러리 · 파일 · 서식 · 목록 · 되돌리기 · 키보드 내리기. 버튼은 누르는 순간 기본 동작을 막아 키보드가 내려가지 않게.

## 프로필
- `/u/:handle` (`src/features/profile/ProfilePage.tsx` · `publicProfile.ts`): 사진 · 이름 · 아이디 · 가입한 때 · 글/댓글 수 · 운영하는 Stack · 쓴 글 / 댓글(내려가면 이어서). 보는 사람이 읽을 수 있는 글 · 댓글만.
- 가입 목록은 본인만 보이므로 프로필에는 운영하는 Stack(주인 · 운영진)만 `profile_stacks` 로. 이름 · 사진을 보여 주는 새 화면은 `profileHref(handle)` 로 연결.

## 소개 · @부르기 · 투표
- 프로필 소개: `profiles.bio` (160자 · 4줄) · `set_profile_bio`. 설정 > 프로필은 닉네임 · 아이디 · 소개를 **한 폼 · 저장 버튼 하나**로.
- @부르기: 인라인 블록 `mention` (attrs id · handle · label, `editor/mention.tsx`) — 화면에는 프로필 배지(지금 사진 · 이름, 화면에 나온 사람을 한 번에 불러옴). '@' 고르기는 `mention_candidates` (그 Stack 멤버 먼저). 글 · 홈 · 댓글에서 쓰고 메시지는 안 씀(`MESSAGE_NODES`). 글 · 댓글에 넣으면 트리거 `private.on_doc_tagged` 가 알림 `tagged` (새로 부른 사람만, 이미 그 댓글로 알림 받은 사람 제외).
- 투표 블록 `poll` (`blocks/Poll.tsx`): 질문 · 선택지는 글 내용 attrs, 고른 것 `stack_poll_votes`(나만 보임) · 개수 `stack_poll_counts`('*' = 참여 인원, 실시간). 투표는 `vote_poll` 로만. 글쓰기 '/' 메뉴에만 (`POST_SLASH_ITEMS`), 글 화면이 `PollPostContext` 로 글 id · 투표 가능 여부를 줌. 노드 뷰 안에서는 글의 목록 · 문단 꾸밈이 붙지 않게 `ul/li/p` 대신 `div/span`.
- 글 올리기 버튼 `PublishButton`(준비되면 포인트 색 · 올리는 중 · 올렸어요), 올리면 쓴 글이 위로 떠나가고 글 화면으로.
- 갤러리 블록 `gallery` (`blocks/Gallery.tsx`, attrs `images: [{src,width,height}]`, 최대 20장): 글 · 홈 · 환영 메시지의 '/' 메뉴. **사진을 한 번에 2장 이상 올리면 어디서든(글 · 댓글 · 메시지) 자동으로 갤러리로 묶음** (`PostEditor` 의 `groupImages`). 보기에서는 칸 사진이 `data-zoomable` 이라 크게 보며 넘기기. 서버에서 사진을 찾는 곳(`post_thumb` · `save_stack_welcome` · `send_message` · `on_message_release_media`)은 갤러리 속 사진도 같이 — **사진을 담는 새 블록을 만들면 여기도**.

## 글 저장 · 운영 기록 · 댓글 반응 · 환영 메시지
- 글 저장: `post_bookmarks`(나만) · `toggle_post_bookmark` · `/saved` (`src/features/bookmarks`, 카드는 피드의 `FeedCard`). 저장 버튼 `SaveButton` (글 머리 아이콘 · 좋아요 옆 알약).
- 투표 마감 시간: poll attrs `endsAt` (ISO) — 지나면 `vote_poll` 이 막고 화면은 `useDeadline` 으로 저절로 '마감됨'.
- 운영 기록 `stack_audit_log`: **함수가 아니라 표 트리거가 남김** (`private.audit` · `audit_*`). 새 운영 기능(표)을 만들면 트리거도 같이. 본인 일 · 로그인 없는 일 · Stack 을 만드는 순간의 기본 설정은 안 남김. 내보내기 · 거절은 커밋 때(deferred) 판단. 보기는 운영 권한이 하나라도 있으면(`can_view_stack_audit`), 1년 뒤 지움. 화면 문장은 `settings/AuditLog.tsx` 의 `sentence` (새 action 을 넣으면 여기도).
- 댓글 반응: `stack_comment_reactions`(나만) + `stack_comments.reaction_counts`(트리거) · `toggle_comment_reaction` (모든 이모지 — 아래 반응 참고).
- 환영 메시지: `stack_welcomes` · `save_stack_welcome`(manage_info, 블록 에디터 내용 · 사진은 그 Stack 저장소만) · `dismiss_stack_welcome`. 새 멤버에게 알림 `welcome`(보낸 사람 없음 = Stack) + 첫 화면 `WelcomeCard`(가입 14일 · 닫으면 끝). 사진 정리 함수가 `stack_welcomes` 도 찾음.

## 포인트 · 상점 · 배지 · 이벤트
- **화면에서는 '포인트'** (서버 이름은 `wallets` · `block_ledger` · `give_blocks` — 화면 문구에 '블록' 쓰지 않음). 아이콘은 입체 동전 `PointCoin3D` (`features/looks/icons3d.tsx`, 그림 재질 색은 index.css `.ill3d` 변수, 그림자 없음).
- 모으기는 서버만: 가입 100 · 출석 `check_in` 10 (7일 연속 +30, 앱을 열 때 `useDailyCheckIn`) · 글 5 · 댓글 1 (멤버 5명 이상 Stack, 하루 한도) · 좋아요 받기 2 (누른 사람마다 글 하나에 한 번, 가입 3일 넘은 계정). 지우거나 가린 글 · 댓글로 받은 것은 돌려받음. 멤버 수는 `public.stack_stats`.
- 상점 `/shop` (`features/shop`): `shop_items`(frame · effect · title) · `buy_shop_item`(사기만 — 착용은 화면에서 골라 둔 뒤 저장) · `equip_shop_item` · 착용 `user_looks`. 모양은 id 로: **사진 꾸미기(kind frame)는 링이 아니라 사진 둘레 스티커 장식** (`features/looks/decos.tsx` — 스프라이트 · 자리 %, 흰 외곽선 스티커, 사진이 17px 이하(16px 아이콘)면 숨김), 닉네임 효과 · 칭호는 `features/looks/catalog.tsx` + index.css (`.name-fx-*` · `.title-chip.title-*`). 꾸미기에는 빛 번짐 없음 (빛은 닉네임 효과만), 싼 것은 가만히 · 비쌀수록 움직임 (움직임은 transform 만). 판매를 끝낼 때는 지우지 말고 `active = false`. 등급(일반 · 고급 · 희귀 · 전설)은 가격으로 (`shop/tiers.ts`), 사면 `PurchaseCelebration`. 가진 물건은 눌러서 고르고(무대에 저장 전 모습) **저장 막대(`SaveBar`)로 저장해야 착용** — 배지 보이기도 같은 막대. 안 가진 물건은 누르면 `PreviewDialog`(입혀 보기 · 사기).
- 칭호: 글자는 직접 (`set_title_text`, 12자), 상점에서는 칭호 디자인(앞 아이콘 · 바탕)을 삼. 글자는 칭호를 고를 때(사기 · 달기 · 글자 바꾸기) 뜨는 `TitleDialog` 에서 정함 (따로 칸 없음). 상점 카드 미리보기 글자는 '나만의 칭호' 고정. 글자나 디자인이 없으면 안 보임.
- 이름 · 사진을 보여 주는 곳은 **`UserAvatar` 에 `userId`**, 이름은 **`NameTag`** (`features/looks/NameTag.tsx`: 효과 · 배지 · `title` 이면 칭호). 꾸미기는 `useLooks` 가 화면의 사람들을 한 번에 불러옴 (`looks_of`, 비로그인도). **이름을 보여 주는 새 화면도 이것으로.**
- 배지 `badges` · `user_badges` (누구나 보임, `hidden` = 이름 옆에 안 보임 · `set_badge_hidden`, 상점 '배지' 탭), 모양은 `BADGE_LOOK` (입체 아이콘). 이벤트 `site_events` (`/events`, 피드 위 `EventStrip`) — `signup_badge` 면 기간 안에 가입한 사람에게 그 배지 (`profiles` 트리거).

## 자동 등업
- 규칙 `stack_promotion_rules` (클래스마다 하나: 가입 며칠 · 방문한 날 · 글 · 댓글 수, 0 = 안 봄 · 모두 채워야, `replace_lower` = 등업 규칙이 있는 더 낮은 클래스는 뺌) · `save_stack_promotions` (manage_classes, 운영진이 아니면 내 최고 클래스 이상 규칙은 그대로). 설정 > 자동 등업 (`settings/PromotionSettings.tsx`, 저장 막대에서 클래스 다음에 저장). 운영 권한이 있는 클래스는 조건 없이 못 줌(화면에서 막음).
- 검사 `private.apply_promotions(stack, user?)`: 글 · 댓글 쓸 때 · 가입할 때 · 방문한 날이 늘 때(`mark_stack_read`, 한국 날짜 하루 한 번 → `stack_member_visits`) 그 사람만, 규칙 저장 때 모든 멤버. **일반 멤버(role member)만**. 한 번 준 클래스는 `private.stack_promotion_done` 에 남겨 운영진이 빼도 다시 안 줌. 저절로 준 클래스는 운영 기록에 안 남김(`stack.auto_promotion` 설정), 규칙 바꾸기는 `promotion.*`.
- 등업하면 알림 `promoted` (excerpt = 클래스 이름, 한 번에 여럿이면 가장 높은 것만). 멤버는 Stack 사이드바 '⋯' → 등업 조건(`PromotionProgressDialog`, `my_promotion_progress`)으로 진행을 봄.

## Stack 채팅방
- 게시판의 한 종류 `stack_boards.kind = 'chat'` (만든 뒤 못 바꿈): 그룹 · 순서 · 사이드바 · 읽기/쓰기 권한(멤버 · 특정 클래스 · 관리자만)을 게시판과 같이 씀. 설정 > 게시판의 '새 채팅방'. 채팅방은 '누구나 읽기' 없음 (check · `save_stack_boards`). 읽기 권한 'managers' 는 게시판에도.
- 메시지 `stack_chat_messages` (읽을 수 있는 사람만 · 실시간) · `send_stack_chat` (사진 · 파일은 그 Stack 저장소의 내 폴더) · `delete_stack_chat` (쓴 사람 · manage_boards, 지운 자리는 남김). 운영진이 남의 것을 지우면 운영 기록 `chat.delete`. 사진 정리 함수가 채팅도 찾음. 글은 채팅방에 못 올림 (트리거 · `useWritableBoards`).
- 화면 `src/features/chat` (`ChatRoom` — 사이드바에서 채팅방을 고르면 Stack 첫 화면 본문이 대화로). 입력 칸 · 내용 보기는 메시지와 같은 `messages/Composer.tsx`. 메시지 오른쪽 '⋯'(늘 보임): 고치기(`edit_stack_chat`, 내 것) · 답장 · 텍스트 복사 · 지우기.
- 이름은 일반 색 + 옆에 배지 (소유자 · 운영진 · 클래스 높은 것 2개): `stack_chat_people` (그 Stack 멤버에게만 역할 · 클래스 id). 작성 중: 비공개 방송 채널 `chat-typing:<채팅방 id>` (`useChatTyping`, 읽을 수 있는 사람만 듣고 쓸 수 있는 사람만 보냄 — `realtime.messages` 정책).

## 메시지 반응 · 답장 · 입력 중
- 반응: `messages.reactions` (이모지 → 누른 사람) · `toggle_message_reaction`. 실시간은 메시지 UPDATE. **반응은 모든 이모지** (서버 `private.is_reaction_emoji` — 이모지 문자만, 한 메시지 · 댓글에 20가지까지). 고르기는 `ReactionPicker` (자주 쓰는 6개 + '모든 이모지' = `EmojiFinder`).
- 고치기 · 지우기 (내 메시지만): `edit_message` · `delete_message` (`edited_at` · `deleted_at`, 지운 것은 자리만 남고 내용 · 반응 비움). 빠지거나 지운 메시지 사진 · 파일은 `private.release_message_media` 로 정리 목록에. 입력 칸 `Composer` 의 `editing` 으로 그 내용을 칸에 넣고 고침.
- 답장: `messages.reply_to` · `send_message(..., p_reply_to)`. 말풍선을 누르면 반응 · 답장 · (상대 것) 신고.
- 입력 중: 비공개 방송 채널 `typing:<대화 id>` (`useTyping`), `realtime.messages` 정책 + `can_use_typing_topic` (두 사람 · 차단 없을 때만).

## 프로필 배너
- `profiles.banner_path` · `set_profile_banner`, 파일은 `profile-banners` 버킷 `<uid>/<uuid>` (8MB, GIF 는 그대로). 설정 > 프로필에서 고르면 바로 저장 (Stack 배너와 같은 `BannerField`). 프로필 화면 위에 3:1, 사진이 배너 아래에 걸쳐 앉음.

## 메시지 · 친구 · 차단
- 메시지(`/messages`, `/messages/:handle`, `src/features/messages`): `conversations`(한 쌍에 하나, user_a < user_b · 각자 읽은 때 · 지운 때) · `messages`. 쓰기는 `send_message` · `mark_conversation_read` · `clear_conversation`(내 쪽만) 함수로만. 목록 · 안 읽은 수는 `my_conversations` · `my_unread_messages`. 대화 안 메시지는 최근 40개씩, 위로 올리면 이어서. 실시간(`useMessagesRealtime`).
- 친구(`/friends`, `src/features/friends`): `friendships`(pending · accepted, 서로 요청하면 바로 친구) · `friend_request` · `friend_respond` · `friend_remove` · `my_friends`. 알림 `friend_request` · `friend_accepted` (Stack 과 상관없어 `notifications.stack_id` 가 비어 있을 수 있음). 사이드바 '내 Stack' 아래 친구 묶음(누르면 메시지).
- 메시지 내용: 댓글과 같은 블록 에디터(`PostEditor` variant comment + `enterSubmits` · `upload`). Enter 보내기 · Shift+Enter 줄바꿈(목록 · 코드 · '/' 메뉴 안에서는 원래대로). 서식 없는 글자만이면 `content` 없이 `body` 만. 사진은 `message-media` 버킷 `<uid>/<uuid>` (보낼 때 서버가 보낸 사람 폴더인지 확인, 메시지가 지워지면 사진도 정리). 말풍선 안 내용은 `.message-content` (말풍선 색을 따라감).
- 메시지 기기 알림: 메시지마다 알림 `message` (기기 알림 전용 — 알림 목록 · 안 읽은 수에서는 뺌, 같은 사람 것은 tag 로 하나로). 대화를 읽거나 지우면 그 사람의 메시지 알림은 지움. 보고 있는 대화는 화면이 보일 때만 읽음(`usePageVisible`)이 되고, `push_job` 은 메시지 알림을 보낸 뒤 2.5초까지 기다렸다가 아직 안 읽었을 때만 보냄 (대화를 보고 있는 사람에게는 기기 알림이 안 감).
- 신고 대상에 사람(`user`) · 메시지(`message`, 대화 상대가 보낸 것만): Stack 이 없어 사이트 운영자가 처리. 프로필 · 대화 메뉴 '신고하기', 상대 말풍선을 누르면 '이 메시지 신고'.
- 차단 `user_blocks` (`block_user` · `unblock_user`): 서로 메시지 · 친구 요청 불가, 친구 관계도 끊김. 화면 이름은 '메시지'.
- 프로필 버튼: 친구 추가/요청 보냄/받기 · 친구(누르면 친구 삭제) · 메시지 · 더 보기(친구 삭제 · 차단 · 신고). 친구 삭제 · 요청 취소/거절 · 차단/차단 풀기 · 대화 지우기는 **한 번 더 묻고** (`ConfirmDialog`/`AskDialog` + 문구는 `friends/confirms.ts`). 되돌리기 번거로운 새 동작도 같이. 프로필 숫자는 `profile_summary`, Stack 탭은 탐색과 같은 카드.

## 앱 설치
- 설정 > 앱으로 설치의 '설치하기': 브라우저 설치 창(`beforeinstallprompt`, `promptInstall`)이 있으면 그것, 없으면(아이폰 · 앱 안 화면 · 한 번 닫은 뒤 등) 기기에 맞춘 안내 창 `InstallGuide` (`installEnv` — 앱 안 화면은 '브라우저로 열기' · 링크 복사). 아이폰 · 아이패드는 `IosGuide` (화면 그림으로 한 단계씩 — 브라우저별: 예전 사파리 아래 가운데 공유 · 새 사파리(Version 26+) 아래 오른쪽 ⋯ → 공유 · 크롬 주소창 오른쪽 · 아이패드 위 오른쪽, '지금 해 보기' 로 실제 화면에 화살표 `IosPointer`).
- 처음 들어오면 3초 뒤 한 번 '앱으로 설치할까요?' 창 `InstallAsk` (AppShell, 이 기기 `stack:install-asked` 에 기록 — 설치하기 · 나중에 어느 쪽이든 다시 안 물음, 이미 앱으로 열었으면 안 띄움).

## 기기 알림 구독 맞추기
- 켜면 이 기기 기록(`stack:push-on:<uid>`: 동의 버전 · 주소). 앱을 열 때와 서비스 워커의 `pushsubscriptionchange` 때 `syncPush` 가 바뀐 주소를 저장하고 예전 주소를 지움 (구독을 잃었으면 다시 구독). 동의 버전이 바뀌면 맞추지 않음.

## 검색
- 글 본문 검색: `stack_posts.body_text` (글 내용의 글자만, 트리거 `private.doc_text`가 채움, pg_trgm 색인). 게시판 안 검색은 제목 · 본문. Ctrl+K 는 내 Stack · Stack · 글 · 사람 · 바로가기 (글 · 사람은 두 글자부터).

## 신고 · 운영
- 신고 `reports` (글 · 댓글 · Stack, 신고 때 내용 snapshot) → `report_content`. 처리: 글 · 댓글은 그 Stack 의 manage_boards (설정 → 신고), 전부는 사이트 운영자(`/admin`). `list_reports` · `moderate`(가리기 · 되돌리기 · 지우기) · `resolve_reports`.
- 가린 글은 읽기 정책으로 작성자 · 운영진만 (`can_see_hidden_post`). 정책에서 쓰는 함수는 anon 도 부를 수 있어야 함 (아니면 비로그인 읽기가 오류). 가린 댓글은 내용을 `private.hidden_comments` 로 옮기고 비움.
- 사이트 운영자: `private.site_admins` (DB 에서만 추가), `is_site_admin()`. 이용 제한: `private.user_suspensions` → `is_account_active()` 가 거짓 → 모든 쓰기 차단.
- **호버해야만 보이는 기능 버튼은 쓰지 않는다** (휴대폰에서 못 씀). 꾸밈(배경)만 호버 OK.

## 피드 · 탐색 · 알림
- Stack 배너: `stacks.banner_path` · `set_stack_banner` (manage_info), 파일은 `stack-banners` 버킷 `<stack id>/<uuid>` (8MB, GIF 는 자르지 않고 그대로). 3:1 로 사이드바 머리 · 탐색 카드 · 링크 미리보기(큰 카드)에 쓰임. Stack 이 지워지면 폴더째 정리.
- 탐색 `/explore`: `explore_stacks` (인기 · 활발한 · 새로운, 삭제 예정 제외). 검색 안 할 때는 섹션(인기 Stack · 지금 인기 글 · 새로 생긴 Stack · 모든 Stack), Stack 이 적으면 위 섹션은 숨김. 카드 최근 글은 `useRecentTitles`. 멤버 수 · 글 수는 `private.stack_stats` (트리거가 맞춤). Stack 소개는 `stacks.description` (`update_stack_description`, 기본 정보 설정).
- 피드 `/`: 가입한 Stack 의 글 (`src/features/feed`). 읽기 권한은 글 정책이 거름. 위: 가입한 Stack 로고 줄(새 글 점 — 마지막으로 본 때는 이 기기 localStorage, Stack 에 들어가면 `markStackSeen`) · 최신 / 이번 주 인기 탭. 카드에서 바로 좋아요(`toggleFeedLike`). 넓은 화면(xl) 오른쪽은 추천 Stack · 지금 인기 글, 로그인 전 · 가입한 Stack 이 없으면 본문에 안내 + 인기 글 + 추천 Stack. 탐색과 같이 쓰는 조각은 `src/features/explore/parts.tsx`.
- 알림 `notifications`: 트리거로만 만듦 (`private.notify` — 스스로 · 동의 전 · 글을 못 읽는 사람 제외). 새 알림 종류를 늘리면 테이블 check(`notifications` · `notification_prefs`) · `set_push_kinds` · `push_job` 문구 · `notificationText` · `PUSH_KINDS` · 알림 화면 `FILTERS`/`KIND_BADGE` 를 같이.
  사이트를 보고 있을 때 새 알림: 화면 위 배너 `InAppNotices` (`announce` — 화면이 보일 때만, 알림 화면 · 그 글 · 메시지 화면에 있으면 안 띄움, 5초 뒤 · 위로 밀기 · X 로 닫힘). 그때 기기 알림은 서비스 워커가 안 띄움 (아이폰 · 사파리는 구독이 끊길 수 있어 늘 띄움).
  글을 열면 그 글의 내 알림을 읽음(`mark_post_notifications_read`, 신고는 그대로). 사이드바 Stack 배지: `my_stack_badges` (새 글 = `stack_reads` 마지막으로 본 뒤 남의 글, 나를 부른 = 안 읽은 댓글 · 답글 · 언급). Stack 에 들어가고 나올 때 `mark_stack_read`, 피드 로고 줄 점도 같은 값.
  종류: 댓글 · 답글 · 언급 · 가입 신청/승인 · 신고 · 좋아요(`post_like`, 안 읽은 같은 글 것은 한 줄로 합침 · `extra` = 나머지 사람 수, 기기 알림은 처음 한 번) · 새 공지(`notice`, 공지가 되는 순간 멤버에게 한 번). 알림 화면은 날짜별 묶음 · 거르기 탭.
- 기기 알림(백그라운드): **켜기 전에 반드시 동의 화면**(`PushConsent`, 버전 `PUSH_CONSENT_VERSION`). 구독은 `save_push_subscription` (브라우저 알림 서비스 주소만 허용), 로그아웃하면 끔.
  알림이 생기면 pg_net → 서버 함수 `supabase/functions/push` → `push_job`/`push_done`. 비밀(VAPID · 호출 비밀)은 Vault 에만 (`npm run push:setup`), 공개 키만 `.env` 의 `VITE_VAPID_PUBLIC_KEY`.
  서버 함수 배포: `npx supabase functions deploy push --project-ref <ref> --no-verify-jwt --use-api` (사용자가 로그인 후 직접).
