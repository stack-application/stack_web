import { useEffect, useState } from 'react';

/**
 * 브라우저 탭 제목.
 * 화면마다 부르고, 여럿이 떠 있으면 가장 나중에 그려진 것(안쪽 화면 · 새로 들어온 화면)이 이긴다.
 * 그 화면이 사라지면 남은 것 중 가장 나중 것으로 돌아감 (페이지 전환 중 나가는 화면이 덮어쓰지 않게).
 */
const SITE = 'Stack';
let seq = 0;
const titles = new Map<number, string>();

function apply() {
  let top = -1;
  for (const k of titles.keys()) if (k > top) top = k;
  document.title = top < 0 ? SITE : titles.get(top)!;
}

type Part = string | null | undefined | false;
const join = (parts: Part[]) => parts.filter((p): p is string => !!p && !!p.trim()).join(' · ');

/** 제목 그대로 (null 이면 이 화면은 제목을 정하지 않음 — 불러오는 중 등) */
export function useDocumentTitle(title: string | null) {
  // 그릴 때 번호를 받음: 부모가 먼저, 안쪽이 나중 → 안쪽(더 자세한 화면)이 이김
  const [id] = useState(() => ++seq);
  useEffect(() => {
    if (title == null) return;
    titles.set(id, title);
    apply();
    return () => {
      titles.delete(id);
      apply();
    };
  }, [id, title]);
}

/** 일반 화면: '알림 - Stack' (자세한 것부터) */
export function usePageTitle(...parts: Part[]) {
  const t = join(parts);
  useDocumentTitle(t ? `${t} - ${SITE}` : SITE);
}

/** Stack 안 화면: '자유게시판 · 우리 Stack - Stack'. Stack 이름이 아직 없으면 정하지 않음 */
export function useStackTitle(stackName: string | null | undefined, ...parts: Part[]) {
  useDocumentTitle(stackName ? `${join([...parts, stackName])} - ${SITE}` : null);
}
