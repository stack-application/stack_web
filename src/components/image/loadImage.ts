const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'];
const MAX_BYTES = 30 * 1024 * 1024;
const MAX_PIXELS = 80_000_000;

export const IMAGE_ACCEPT = ACCEPT.join(',');

/** 파일 → 디코딩된 이미지 (EXIF 회전은 브라우저가 반영). 실패하면 이유를 담은 오류 */
export async function loadImageFile(file: File): Promise<{ img: HTMLImageElement; url: string }> {
  if (!ACCEPT.includes(file.type)) throw new Error('JPG, PNG, WebP, GIF, AVIF 이미지만 올릴 수 있어요.');
  if (file.size > MAX_BYTES) throw new Error('30MB 이하의 이미지만 올릴 수 있어요.');
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('이미지를 열 수 없어요. 다른 파일을 골라 주세요.');
  }
  if (!img.naturalWidth || !img.naturalHeight) {
    URL.revokeObjectURL(url);
    throw new Error('이미지를 열 수 없어요. 다른 파일을 골라 주세요.');
  }
  if (img.naturalWidth * img.naturalHeight > MAX_PIXELS) {
    URL.revokeObjectURL(url);
    throw new Error('이미지가 너무 커요. 8000만 화소 이하로 줄여 주세요.');
  }
  return { img, url };
}
