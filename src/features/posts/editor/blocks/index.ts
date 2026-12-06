import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import type { Extensions } from '@tiptap/react';
import { Banner } from './Banner';
import { Callout } from './Callout';
import { FileBlock } from './FileBlock';
import { Gallery } from './Gallery';
import { LinkButton } from './LinkButton';
import { LinkCard } from './LinkCard';
import { Poll } from './Poll';
import { TABLE_EXTENSIONS } from './Table';

// 토글 펼침 단추 (꺾쇠). 우리가 만든 고정 SVG 만 넣음
const CHEVRON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

/**
 * 토글을 펼치고 접을 때 높이가 부드럽게 바뀌게.
 * 토글은 내용에 hidden 을 붙였다 뗌 → 바뀌기 전 높이를 재 두고, 바뀐 뒤 높이까지 Web Animations 로
 * (글 내용 DOM 의 속성은 건드리지 않아 에디터가 다시 그리지 않음). 이 이벤트는 거품이 없어 capture 로 받음
 */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
function animateToggle(e: Event) {
  const el = e.target;
  if (!(el instanceof HTMLElement) || el.dataset.type !== 'detailsContent') return;
  const from = el.getBoundingClientRect().height;
  const wasHidden = el.hasAttribute('hidden');
  // 토글 쪽 처리(hidden 바꾸기)가 끝난 뒤 새 높이를 재서 움직임
  queueMicrotask(() => {
    el.getAnimations().forEach((a) => a.cancel());
    const to = el.hasAttribute('hidden') ? 0 : el.scrollHeight;
    el.animate(
      [
        { height: `${from}px`, opacity: wasHidden ? 0 : 1 },
        { height: `${to}px`, opacity: wasHidden ? 1 : 0 },
      ],
      { duration: 260, easing: EASE },
    );
  });
}
if (typeof document !== 'undefined') document.addEventListener('toggleDetailsContent', animateToggle, true);

/** 글 · 홈 어디서나 쓰는 블록: 표 · 링크 · 파일 · 콜아웃 · 토글 · 배너 · 버튼 */
export const BLOCK_EXTENSIONS: Extensions = [
  ...TABLE_EXTENSIONS,
  LinkCard,
  FileBlock,
  // 갤러리: 사진 여러 장 묶음
  Gallery,
  Callout,
  Banner,
  LinkButton,
  // 투표: 글에서만 넣음 ('/' 메뉴는 글쓰기에만 — POST_SLASH_ITEMS)
  Poll,
  Details.configure({
    // 펼침 상태를 글에 저장 (쓴 사람이 둔 대로 보임, 보는 사람은 눌러서 바꿔 볼 수 있음)
    persist: true,
    openWithoutDelay: true,
    HTMLAttributes: { class: 'post-toggle' },
    renderToggleButton: ({ element, isOpen }) => {
      element.setAttribute('aria-label', isOpen ? '접기' : '펼치기');
      element.setAttribute('aria-expanded', String(isOpen));
      if (!element.firstChild) element.innerHTML = CHEVRON;
    },
  }),
  DetailsSummary,
  DetailsContent,
];
