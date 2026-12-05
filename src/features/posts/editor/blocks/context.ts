import { createContext, useContext } from 'react';

/** 블록(배너 · 새 글 등)이 쓰는 Stack 정보 (블록은 에디터 안에서 그려져서 위에서 넘겨줌) */
export interface BlockCtx {
  stackId: string;
  slug: string;
  /** 사진을 올릴 사람 (쓰는 중일 때) */
  uid: string | null;
}
export const BlockContext = createContext<BlockCtx | null>(null);
export const useBlockCtx = () => useContext(BlockContext);
