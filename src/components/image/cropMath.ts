/**
 * 사진 자르기 계산.
 * 좌표계: 자르기 틀(frame)의 중심이 원점. offset = 사진 중심의 위치(px), scale = 원본 1px → 화면 px.
 * 사진은 offset 으로 이동 → rotation 만큼 회전 → scale(·뒤집기) 순서로 그려진다.
 */

export interface Size {
  w: number;
  h: number;
}
export interface Vec {
  x: number;
  y: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function rotate(v: Vec, deg: number): Vec {
  const r = rad(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

function corners(frame: Size): Vec[] {
  const x = frame.w / 2;
  const y = frame.h / 2;
  return [
    { x: -x, y: -y },
    { x, y: -y },
    { x, y },
    { x: -x, y },
  ];
}

/** 회전 상태에서 틀을 빈틈없이 덮는 최소 배율 */
export function minScale(img: Size, frame: Size, rotation: number): number {
  let m = 0;
  for (const c of corners(frame)) {
    const a = rotate(c, -rotation);
    m = Math.max(m, Math.abs(a.x) / (img.w / 2), Math.abs(a.y) / (img.h / 2));
  }
  return m;
}

/**
 * 사진이 틀 밖으로 빈틈을 만들지 않도록 위치를 제한.
 * 사진 좌표계로 돌려 보면 제약이 축에 평행한 사각형이 되므로 정확히 계산된다.
 */
export function clampOffset(offset: Vec, scale: number, rotation: number, img: Size, frame: Size): Vec {
  const as = corners(frame).map((c) => rotate(c, -rotation));
  const hw = (scale * img.w) / 2;
  const hh = (scale * img.h) / 2;
  const u = rotate(offset, -rotation);
  const minX = Math.max(...as.map((a) => a.x)) - hw;
  const maxX = Math.min(...as.map((a) => a.x)) + hw;
  const minY = Math.max(...as.map((a) => a.y)) - hh;
  const maxY = Math.min(...as.map((a) => a.y)) + hh;
  const cu = {
    x: minX > maxX ? (minX + maxX) / 2 : clamp(u.x, minX, maxX),
    y: minY > maxY ? (minY + maxY) / 2 : clamp(u.y, minY, maxY),
  };
  return rotate(cu, rotation);
}

/** 특정 점(틀 중심 기준)을 고정한 채 배율 변경 */
export function zoomAround(offset: Vec, from: number, to: number, point: Vec): Vec {
  const k = to / from;
  return { x: point.x - (point.x - offset.x) * k, y: point.y - (point.y - offset.y) * k };
}

/** 영역 안에 비율을 유지하며 가장 크게 */
export function fit(aspect: number, box: Size): Size {
  return box.w / box.h > aspect ? { w: box.h * aspect, h: box.h } : { w: box.w, h: box.w / aspect };
}
