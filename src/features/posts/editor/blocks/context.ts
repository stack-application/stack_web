import { createContext, useContext } from 'react';
import type { UploadedImage } from '@/features/posts/api';

/** 블록(배너 · 새 글 등)이 쓰는 Stack 정보 (블록은 에디터 안에서 그려져서 위에서 넘겨줌) */
export interface BlockCtx {
  stackId: string;
  slug: string;
  /** 사진을 올릴 사람 (쓰는 중일 때) */
  uid: string | null;
  /** 이 에디터의 사진 올리기 (메시지처럼 저장소가 다른 곳 — 없으면 이 Stack 의 글 사진) */
  uploadImage?: (file: File) => Promise<UploadedImage>;
}
export const BlockContext = createContext<BlockCtx | null>(null);
export const useBlockCtx = () => useContext(BlockContext);
