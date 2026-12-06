/**
 * 화면 밖 꾸미기 애니메이션 멈추기 (성능).
 * 닉네임 효과 · 칭호 글자의 흐르는 색은 브라우저 합성(GPU)으로 못 돌려서 매 프레임 다시 그려야 함 →
 * 화면(스크롤 영역 포함)에 안 보이는 동안은 data-offscreen 을 붙여 멈춤 (index.css).
 * React 상태 없이 DOM 에 바로 — 하나의 IntersectionObserver 를 같이 씀.
 *
 * 쓰는 법: <span ref={pauseOffscreen}> (React 19 ref 정리 함수로 관찰을 끝냄)
 */
let io: IntersectionObserver | null = null;

function observer() {
  if (!io) {
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          if (e.isIntersecting) delete el.dataset.offscreen;
          else el.dataset.offscreen = '';
        }
      },
      // 조금 앞서 다시 움직이게 (스크롤해 들어오는 순간 이미 돌고 있도록)
      { rootMargin: '120px' },
    );
  }
  return io;
}

export function pauseOffscreen(el: HTMLElement | null) {
  if (!el || typeof IntersectionObserver === 'undefined') return;
  const o = observer();
  o.observe(el);
  return () => {
    o.unobserve(el);
    delete el.dataset.offscreen;
  };
}
