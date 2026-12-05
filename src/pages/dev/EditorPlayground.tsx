import type { JSONContent } from '@tiptap/react';
import { useState } from 'react';
import { EMPTY_DOC } from '@/features/posts/editor/extensions';
import { PostEditor } from '@/features/posts/editor/PostEditor';
import { PostContent } from '@/features/posts/PostContent';

/** 개발 전용: 글 에디터 · 보기 확인 (/dev/editor). 저장 · 사진 올리기는 하지 않음 */
export function EditorPlayground() {
  const [doc, setDoc] = useState<JSONContent>(EMPTY_DOC);
  return (
    <div className="mx-auto grid w-full max-w-[1400px] gap-10 px-16 py-8 xl:grid-cols-2">
      <section>
        <p className="mb-3 text-xs font-medium text-text-subtle">쓰기</p>
        <PostEditor stackId="dev" uid="dev" initial={EMPTY_DOC} onChange={setDoc} />
      </section>
      <section>
        <p className="mb-3 text-xs font-medium text-text-subtle">보기</p>
        <PostContent doc={doc} />
      </section>
    </div>
  );
}
