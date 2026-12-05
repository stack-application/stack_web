import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

export type AnchorPlacement = 'bottom-start' | 'bottom-end' | 'top-start';

/**
 * 앵커(버튼 등)에 붙어 뜨는 팝업의 위치.
 * 원하는 방향(아래/위)에 공간이 없으면 반대로 뒤집고, 양쪽 다 부족하면 넓은 쪽에 열고 안에서 스크롤.
 * 팝업이 그려진 뒤 실제 높이로 한 번 더 계산한다.
 */
export function useAnchoredPosition({
  open,
  anchor,
  popup,
  placement,
  width,
}: {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  popup: RefObject<HTMLElement | null>;
  placement: AnchorPlacement;
  width: number;
}) {
  const [style, setStyle] = useState<CSSProperties>({});
  const [up, setUp] = useState(placement === 'top-start');

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(width, window.innerWidth - 16);
      let left = placement === 'bottom-end' ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));

      const GAP = 6;
      const EDGE = 8;
      const h = popup.current?.scrollHeight ?? 0;
      const below = window.innerHeight - r.bottom - GAP - EDGE;
      const above = r.top - GAP - EDGE;
      const wantUp = placement === 'top-start';
      const fitsWanted = h <= (wantUp ? above : below);
      const fitsOther = h <= (wantUp ? below : above);
      const goUp = fitsWanted ? wantUp : fitsOther ? !wantUp : above > below;
      const room = goUp ? above : below;

      setUp(goUp);
      setStyle({
        left,
        width: w,
        ...(goUp ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
        ...(h > room ? { maxHeight: room, overflowY: 'auto' as const } : {}),
      });
    };
    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor, popup, placement, width]);

  const origin = `${up ? 'bottom' : 'top'} ${placement === 'bottom-end' ? 'right' : 'left'}`;
  return { style, up, origin };
}
