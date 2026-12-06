import type { CSSProperties, ReactNode } from 'react';
import { pauseOffscreen } from './offscreen';

/**
 * 사진 꾸미기 (상점 '꾸미기'): 사진 둘레에 붙는 스티커 장식.
 * - 스티커 그림은 흰 외곽선 + 말랑한 색 + 위쪽 반사광 (그림자 · 빛 번짐 없음). 색은 index.css 의 .avatar-deco 변수 (--deco-*)
 * - 자리는 사진 칸 기준 % (x · y = 스티커 가운데, w = 사진 폭 대비 크기). 사진이 아주 작으면 index.css 가 장식을 숨김
 * - 싼 것은 가만히, 비쌀수록 움직임 (a: float · beat · twinkle · fall · swing · orbit)
 */

const OUT = { stroke: 'var(--deco-outline)', strokeWidth: 2.6, strokeLinejoin: 'round' as const, paintOrder: 'stroke' as const };
const SHINE = { fill: 'var(--deco-shine)', opacity: 0.75 };

type SpriteFn = (color?: string) => ReactNode;

const SPRITES: Record<string, SpriteFn> = {
  heart: (c = 'var(--deco-pink)') => (
    <>
      <path d="M16 28C6.5 21.5 3.5 15.6 3.5 11c0-4 3-6.8 6.4-6.8 2.7 0 4.8 1.5 6.1 3.8 1.3-2.3 3.4-3.8 6.1-3.8 3.4 0 6.4 2.8 6.4 6.8 0 4.6-3 10.5-12.5 17z" fill={c} {...OUT} />
      <ellipse cx="9.6" cy="10" rx="2.6" ry="1.6" transform="rotate(-35 9.6 10)" {...SHINE} />
    </>
  ),
  star: (c = 'var(--deco-yellow)') => (
    <>
      <path
        d="M16 3.5l3.6 7.6 8.3 1.1-6.1 5.8 1.6 8.2L16 22.2l-7.4 4 1.6-8.2-6.1-5.8 8.3-1.1z"
        fill={c}
        {...OUT}
      />
      <ellipse cx="13" cy="11.5" rx="2" ry="1.2" transform="rotate(-30 13 11.5)" {...SHINE} />
    </>
  ),
  sparkle: (c = 'var(--deco-yellow)') => (
    <path d="M16 2.5c1.2 8.6 4.9 12.3 13.5 13.5-8.6 1.2-12.3 4.9-13.5 13.5C14.8 20.9 11.1 17.2 2.5 16 11.1 14.8 14.8 11.1 16 2.5z" fill={c} {...OUT} />
  ),
  leaf: (c = 'var(--deco-leaf)') => (
    <>
      <path d="M5.5 26.5C5.5 14.5 13.5 5.8 27 5c.2 13.2-8 21.5-21.5 21.5z" fill={c} {...OUT} />
      <path d="M8 24c4.5-5.5 9-9.5 15-14" stroke="var(--deco-leaf-vein)" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  ),
  flower: (c = 'var(--deco-pink)') => (
    <>
      <g {...OUT} fill={c}>
        <circle cx="16" cy="8.5" r="5.5" />
        <circle cx="23.2" cy="13.8" r="5.5" />
        <circle cx="20.4" cy="22.3" r="5.5" />
        <circle cx="11.6" cy="22.3" r="5.5" />
        <circle cx="8.8" cy="13.8" r="5.5" />
      </g>
      <g fill={c}>
        <circle cx="16" cy="8.5" r="5.5" />
        <circle cx="23.2" cy="13.8" r="5.5" />
        <circle cx="20.4" cy="22.3" r="5.5" />
        <circle cx="11.6" cy="22.3" r="5.5" />
        <circle cx="8.8" cy="13.8" r="5.5" />
      </g>
      <circle cx="16" cy="16" r="4" fill="var(--deco-yellow)" />
      <ellipse cx="14.4" cy="7" rx="1.8" ry="1.1" transform="rotate(-25 14.4 7)" {...SHINE} />
    </>
  ),
  sun: () => (
    <>
      <g stroke="var(--deco-outline)" strokeWidth="6" strokeLinecap="round">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="16" y1="3.5" x2="16" y2="6.5" transform={`rotate(${a} 16 16)`} />
        ))}
      </g>
      <g stroke="var(--deco-orange)" strokeWidth="2.6" strokeLinecap="round">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="16" y1="3.5" x2="16" y2="6.5" transform={`rotate(${a} 16 16)`} />
        ))}
      </g>
      <circle cx="16" cy="16" r="7.5" fill="var(--deco-yellow)" {...OUT} />
      <ellipse cx="13.5" cy="13" rx="2.2" ry="1.3" transform="rotate(-30 13.5 13)" {...SHINE} />
    </>
  ),
  cloud: () => (
    <>
      <path d="M9.5 25a5.5 5.5 0 0 1-.6-11 7.6 7.6 0 0 1 14.6-1.6A5.9 5.9 0 0 1 23.3 25z" fill="var(--deco-white)" {...OUT} />
      <ellipse cx="13.5" cy="12.4" rx="2.4" ry="1.2" transform="rotate(-20 13.5 12.4)" fill="var(--deco-sky)" opacity="0.35" />
    </>
  ),
  note: (c = 'var(--deco-blue)') => (
    <>
      <path d="M13 23.5V7.2l12-2.7v15.5" fill="none" stroke="var(--deco-outline)" strokeWidth="6" strokeLinejoin="round" />
      <path d="M13 23.5V7.2l12-2.7v15.5" fill="none" stroke={c} strokeWidth="2.6" strokeLinejoin="round" />
      <ellipse cx="9.6" cy="23.8" rx="4.4" ry="3.4" fill={c} {...OUT} />
      <ellipse cx="21.6" cy="20.3" rx="4.4" ry="3.4" fill={c} {...OUT} />
    </>
  ),
  snow: () => (
    <>
      <g stroke="var(--deco-outline)" strokeWidth="5.6" strokeLinecap="round">
        <path d="M16 4v24M5.6 10l20.8 12M5.6 22l20.8-12" />
      </g>
      <g stroke="var(--deco-sky)" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d="M16 4v24M5.6 10l20.8 12M5.6 22l20.8-12" />
        <path d="M13 6.5l3 2.5 3-2.5M13 25.5l3-2.5 3 2.5" />
      </g>
    </>
  ),
  candy: () => (
    <>
      <path d="M8 16 2.5 11v10zM24 16l5.5-5v10z" fill="var(--deco-pink)" {...OUT} />
      <circle cx="16" cy="16" r="8" fill="var(--deco-white)" {...OUT} />
      <path d="M16 8a8 8 0 0 1 0 16M10.3 10.3a8 8 0 0 1 11.4 11.4" stroke="var(--deco-red)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <ellipse cx="13" cy="12" rx="2" ry="1.2" transform="rotate(-30 13 12)" {...SHINE} />
    </>
  ),
  petal: () => (
    <path d="M16 28C9 22 6.5 15 9 8.5l3.5 2.8L16 5l3.5 6.3L23 8.5c2.5 6.5 0 13.5-7 19.5z" fill="var(--deco-blossom)" {...OUT} />
  ),
  planet: () => (
    <>
      <circle cx="16" cy="16" r="8" fill="var(--deco-purple)" {...OUT} />
      <ellipse cx="16" cy="16" rx="14" ry="4.4" transform="rotate(-20 16 16)" fill="none" stroke="var(--deco-outline)" strokeWidth="5" />
      <ellipse cx="16" cy="16" rx="14" ry="4.4" transform="rotate(-20 16 16)" fill="none" stroke="var(--deco-yellow)" strokeWidth="2" />
      <ellipse cx="13" cy="12.5" rx="2.4" ry="1.4" transform="rotate(-30 13 12.5)" {...SHINE} />
    </>
  ),
  /** 하트 눈 얼굴 말풍선 */
  bubble: () => (
    <>
      <path d="M16 3.5c7.5 0 13 4.6 13 10.6S23.5 24.7 16 24.7c-1.5 0-3-.2-4.3-.6L6 27.5l1.6-5.4C4.8 20.2 3 17.3 3 14.1 3 8.1 8.5 3.5 16 3.5z" fill="var(--deco-white)" {...OUT} />
      <circle cx="16" cy="14.2" r="7.2" fill="var(--deco-yellow)" />
      <path d="M12.6 15.8c-2-1.4-3-2.5-3-3.7 0-1 .8-1.7 1.6-1.7.6 0 1.1.3 1.4.9.3-.6.8-.9 1.4-.9.9 0 1.6.7 1.6 1.7 0 1.2-1 2.3-3 3.7z" fill="var(--deco-red)" />
      <path d="M19.4 15.8c-2-1.4-3-2.5-3-3.7 0-1 .8-1.7 1.6-1.7.6 0 1.1.3 1.4.9.3-.6.8-.9 1.4-.9.9 0 1.6.7 1.6 1.7 0 1.2-1 2.3-3 3.7z" fill="var(--deco-red)" />
      <path d="M13.4 18.2c1.6 1.4 3.6 1.4 5.2 0" stroke="var(--deco-brown)" strokeWidth="1.3" strokeLinecap="round" fill="none" />
    </>
  ),
  rainbow: () => (
    <>
      <path d="M3 22a13 13 0 0 1 26 0" fill="none" stroke="var(--deco-outline)" strokeWidth="12" strokeLinecap="round" />
      <path d="M3 22a13 13 0 0 1 26 0" fill="none" stroke="var(--deco-red)" strokeWidth="3" strokeLinecap="round" />
      <path d="M6.2 22a9.8 9.8 0 0 1 19.6 0" fill="none" stroke="var(--deco-yellow)" strokeWidth="3" strokeLinecap="round" />
      <path d="M9.4 22a6.6 6.6 0 0 1 13.2 0" fill="none" stroke="var(--deco-leaf)" strokeWidth="3" strokeLinecap="round" />
      <path d="M12.6 22a3.4 3.4 0 0 1 6.8 0" fill="none" stroke="var(--deco-blue)" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
};

export type DecoAnim = 'float' | 'beat' | 'twinkle' | 'fall' | 'swing';
interface Piece {
  s: keyof typeof SPRITES;
  /** 가운데 자리 (사진 칸 기준 %) */
  x: number;
  y: number;
  /** 크기 (사진 폭 대비 %) */
  w: number;
  r?: number;
  a?: DecoAnim;
  /** 움직임 시작 지연 (초) */
  d?: number;
  c?: string;
}
interface Deco {
  pieces: Piece[];
  /** 사진 둘레를 도는 것들 */
  orbit?: Piece[];
}

export const DECOS: Record<string, Deco> = {
  // ── 가만히 ──
  frame_ring: { pieces: [{ s: 'heart', x: 88, y: 14, w: 32, r: 14 }] },
  frame_mint: {
    pieces: [
      { s: 'leaf', x: 10, y: 84, w: 34, r: -8 },
      { s: 'leaf', x: 28, y: 98, w: 24, r: 50 },
    ],
  },
  frame_coral: { pieces: [{ s: 'flower', x: 12, y: 14, w: 36 }] },
  frame_sunny: { pieces: [{ s: 'sun', x: 86, y: 14, w: 40 }] },
  frame_split: {
    pieces: [
      { s: 'star', x: 12, y: 16, w: 28, r: -14 },
      { s: 'star', x: 90, y: 86, w: 22, r: 16 },
    ],
  },
  frame_dots: {
    pieces: [
      { s: 'cloud', x: 10, y: 88, w: 42 },
      { s: 'cloud', x: 92, y: 78, w: 32 },
    ],
  },
  // ── 움직임 ──
  frame_glow: {
    pieces: [
      { s: 'note', x: 90, y: 16, w: 30, r: 10, a: 'float' },
      { s: 'note', x: 8, y: 34, w: 22, r: -12, a: 'float', d: 0.9, c: 'var(--deco-pink)' },
    ],
  },
  frame_pulse: {
    pieces: [
      { s: 'heart', x: 88, y: 12, w: 32, r: 14, a: 'beat' },
      { s: 'heart', x: 8, y: 80, w: 24, r: -16, a: 'beat', d: 0.35 },
      { s: 'heart', x: 98, y: 58, w: 16, r: 20, a: 'beat', d: 0.7 },
    ],
  },
  frame_gold: {
    pieces: [
      { s: 'sparkle', x: 90, y: 10, w: 28, a: 'twinkle' },
      { s: 'sparkle', x: 6, y: 30, w: 18, a: 'twinkle', d: 0.6 },
      { s: 'sparkle', x: 94, y: 70, w: 16, a: 'twinkle', d: 1.1 },
      { s: 'sparkle', x: 16, y: 94, w: 22, a: 'twinkle', d: 0.3 },
    ],
  },
  frame_twin: {
    pieces: [
      { s: 'star', x: 88, y: 12, w: 30, r: 12, a: 'twinkle' },
      { s: 'star', x: 10, y: 88, w: 24, r: -14, a: 'twinkle', d: 0.8 },
      { s: 'sparkle', x: 4, y: 22, w: 16, a: 'twinkle', d: 0.4 },
      { s: 'sparkle', x: 98, y: 76, w: 14, a: 'twinkle', d: 1.2 },
    ],
  },
  frame_comet: {
    pieces: [
      { s: 'snow', x: 86, y: 8, w: 26, a: 'fall' },
      { s: 'snow', x: 12, y: 18, w: 20, a: 'fall', d: 1.1 },
      { s: 'snow', x: 98, y: 50, w: 16, a: 'fall', d: 2.2 },
      { s: 'snow', x: 4, y: 62, w: 14, a: 'fall', d: 0.6 },
    ],
  },
  frame_candy: {
    pieces: [
      { s: 'candy', x: 88, y: 14, w: 36, r: -20, a: 'swing' },
      { s: 'candy', x: 10, y: 86, w: 30, r: 25, a: 'swing', d: 0.7 },
      { s: 'heart', x: 6, y: 20, w: 16, a: 'beat', d: 0.3 },
    ],
  },
  frame_rainbow: {
    pieces: [
      { s: 'rainbow', x: 82, y: 14, w: 46, r: 30 },
      { s: 'cloud', x: 98, y: 32, w: 28, a: 'float' },
      { s: 'cloud', x: 8, y: 88, w: 34, a: 'float', d: 1 },
      { s: 'sparkle', x: 10, y: 18, w: 16, a: 'twinkle', d: 0.5 },
    ],
  },
  frame_sunset: {
    pieces: [
      { s: 'flower', x: 12, y: 12, w: 34, c: 'var(--deco-blossom)' },
      { s: 'petal', x: 90, y: 10, w: 20, a: 'fall', r: 20 },
      { s: 'petal', x: 98, y: 46, w: 16, a: 'fall', d: 1.2, r: -30 },
      { s: 'petal', x: 4, y: 58, w: 18, a: 'fall', d: 2.1, r: 40 },
      { s: 'petal', x: 76, y: 96, w: 14, a: 'fall', d: 0.6, r: -10 },
    ],
  },
  frame_aurora: {
    pieces: [
      { s: 'bubble', x: 6, y: 16, w: 42, r: -8, a: 'float' },
      { s: 'heart', x: 92, y: 12, w: 30, r: 16, a: 'beat' },
      { s: 'heart', x: 100, y: 50, w: 18, r: 22, a: 'beat', d: 0.5 },
      { s: 'heart', x: 6, y: 72, w: 24, r: -18, a: 'beat', d: 0.25 },
      { s: 'sparkle', x: 84, y: 92, w: 16, a: 'twinkle', d: 0.8, c: 'var(--deco-pink)' },
    ],
  },
  frame_galaxy: {
    pieces: [
      { s: 'sparkle', x: 92, y: 8, w: 20, a: 'twinkle' },
      { s: 'sparkle', x: 4, y: 70, w: 16, a: 'twinkle', d: 0.9 },
      { s: 'star', x: 8, y: 12, w: 18, a: 'twinkle', d: 0.4 },
    ],
    orbit: [
      { s: 'planet', x: 50, y: -8, w: 32 },
      { s: 'star', x: 50, y: 108, w: 20, c: 'var(--deco-sky)' },
    ],
  },
};

/** 움직이는 꾸미기 (상점 '움직임' 표시) */
export const ANIMATED_DECOS = new Set(Object.entries(DECOS).filter(([, d]) => d.orbit || d.pieces.some((p) => p.a)).map(([id]) => id));

function PieceView({ p }: { p: Piece }) {
  // 스티커는 사진 가장자리에 살짝 걸치게: 자리는 가운데 쪽으로 조금 당기고, 크기는 조금 키움
  const pull = (v: number) => 50 + (v - 50) * 0.92;
  const style: CSSProperties = {
    left: `${pull(p.x)}%`,
    top: `${pull(p.y)}%`,
    width: `${p.w * 1.2}%`,
    transform: `translate(-50%, -50%) rotate(${p.r ?? 0}deg)`,
  };
  return (
    <span className="deco-piece" style={style}>
      <span className={p.a ? `deco-anim deco-${p.a}` : 'deco-anim'} style={p.d ? { animationDelay: `${p.d}s` } : undefined}>
        <svg viewBox="0 0 32 32" overflow="visible">
          {SPRITES[p.s]!(p.c)}
        </svg>
      </span>
    </span>
  );
}

/** 사진 위에 겹치는 장식 층 (사진 칸 안 절대 배치, 밖으로 넘침) */
export function DecoLayer({ id }: { id: string }) {
  const deco = DECOS[id];
  if (!deco) return null;
  return (
    <span aria-hidden className="deco-layer" ref={ANIMATED_DECOS.has(id) ? pauseOffscreen : undefined}>
      {deco.orbit && (
        <span className="deco-orbit">
          {deco.orbit.map((p, i) => (
            <PieceView key={i} p={p} />
          ))}
        </span>
      )}
      {deco.pieces.map((p, i) => (
        <PieceView key={i} p={p} />
      ))}
    </span>
  );
}
