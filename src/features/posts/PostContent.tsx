import type { Extensions, JSONContent } from '@tiptap/react';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo } from 'react';
import { baseExtensions, COMMENT_MARKS, COMMENT_NODES, commentExtensions, dropAutoTrailing, sanitizeDoc } from './editor/extensions';

/** 글 내용 보기 (쓰기와 같은 틀 · 우리 저장소 사진 · 허용한 링크만 · 쓴 그대로, 에디터가 스스로 붙인 끝 빈 줄만 빼고) */
export function PostContent({ doc, extensions, variant = 'post' }: { doc: JSONContent; extensions?: Extensions; variant?: 'post' | 'comment' }) {
  const comment = variant === 'comment';
  const safe = useMemo(() => dropAutoTrailing(sanitizeDoc(doc, comment ? { nodes: COMMENT_NODES, marks: COMMENT_MARKS } : undefined)), [doc, comment]);
  const editor = useEditor({
    extensions: comment ? commentExtensions({ editable: false }) : baseExtensions({ editable: false, extra: extensions }),
    content: safe,
    editable: false,
    immediatelyRender: true,
    editorProps: { attributes: { class: comment ? 'post-content comment-content outline-none' : 'post-content outline-none' } },
  });
  // 실시간으로 고쳐진 글
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.commands.setContent(safe, { emitUpdate: false });
  }, [editor, safe]);
  return <EditorContent editor={editor} />;
}
