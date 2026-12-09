import type { Extensions, JSONContent } from '@tiptap/react';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo, useState } from 'react';
import { Lightbox, type LightboxImage } from '@/components/image/Lightbox';
import { baseExtensions, COMMENT_MARKS, COMMENT_NODES, commentExtensions, dropAutoTrailing, MESSAGE_NODES, sanitizeDoc } from './editor/extensions';

/**
 * 글 내용 보기 (쓰기와 같은 틀 · 우리 저장소 사진 · 허용한 링크만 · 쓴 그대로, 에디터가 스스로 붙인 끝 빈 줄만 빼고).
 * 사진을 누르면 크게 보기 (이 글의 사진끼리 넘겨 봄)
 */
export function PostContent({
  doc,
  extensions,
  variant = 'post',
  files = false,
}: {
  doc: JSONContent;
  extensions?: Extensions;
  variant?: 'post' | 'comment';
  /** comment 틀에서 파일 블록도 보여 줌 (메시지) */
  files?: boolean;
}) {
  const comment = variant === 'comment';
  const safe = useMemo(
    () => dropAutoTrailing(sanitizeDoc(doc, comment ? { nodes: files ? MESSAGE_NODES : COMMENT_NODES, marks: COMMENT_MARKS } : undefined)),
    [doc, comment, files],
  );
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

  const [viewer, setViewer] = useState<{ images: LightboxImage[]; start: number } | null>(null);
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const img = (e.target as HTMLElement).closest<HTMLImageElement>('img[data-zoomable]');
    if (!img) return;
    // 링크 안 사진은 링크대로
    if (img.closest('a')) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLImageElement>('img[data-zoomable]')].filter((x) => !x.closest('a'));
    setViewer({ images: all.map((el) => ({ src: el.currentSrc || el.src, original: el.dataset.original, el })), start: Math.max(0, all.indexOf(img)) });
  };

  return (
    <div onClick={onClick} className="[&_img[data-zoomable]]:cursor-zoom-in">
      <EditorContent editor={editor} />
      {viewer && <Lightbox images={viewer.images} start={viewer.start} onClose={() => setViewer(null)} />}
    </div>
  );
}
