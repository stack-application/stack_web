import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Download, File, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { downloadHref, fileExt, formatBytes, isFileUrl } from '../../files';

/** 파일: 이름 · 종류 · 크기 상자. 보기에서는 누르면 내려받기 (원래 이름으로) */
export const FileBlock = Node.create({
  name: 'file',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: '', parseHTML: (el) => el.getAttribute('data-src') ?? '', renderHTML: (a) => ({ 'data-src': a.src }) },
      name: { default: '', parseHTML: (el) => el.getAttribute('data-name') ?? '', renderHTML: (a) => ({ 'data-name': a.name }) },
      size: { default: 0, parseHTML: (el) => Number(el.getAttribute('data-size')) || 0, renderHTML: (a) => ({ 'data-size': String(a.size) }) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-file]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-file': '' })],
  addNodeView: () => ReactNodeViewRenderer(FileView),
});

const KIND: [RegExp, LucideIcon, string][] = [
  [/^(pdf|txt|md|rtf|doc|docx|hwp|hwpx|odt|epub|json)$/, FileText, '문서'],
  [/^(xls|xlsx|csv|ods)$/, FileSpreadsheet, '표'],
  [/^(ppt|pptx|odp)$/, FileText, '발표'],
  [/^(zip|7z|rar|gz|tar)$/, FileArchive, '압축'],
  [/^(mp3|wav|m4a|ogg|flac)$/, FileAudio, '소리'],
  [/^(mp4|mov|webm)$/, FileVideo, '영상'],
  [/^(png|jpg|gif|webp)$/, FileImage, '사진'],
];

function FileView({ node, editor, selected }: NodeViewProps) {
  const editing = editor.isEditable;
  const src = String(node.attrs.src ?? '');
  const name = String(node.attrs.name ?? '') || '파일';
  const size = Number(node.attrs.size) || 0;
  if (!isFileUrl(src)) return <NodeViewWrapper />;
  const ext = fileExt(name);
  const [, Icon] = KIND.find(([re]) => ext && re.test(ext)) ?? [null, File];

  const card = (
    <span
      className={cn(
        // 색은 스타일 파일(.file-card)에서: 말풍선 안에서는 말풍선 색을 따라가게 덮어씀
        'file-card flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
        selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
      )}
    >
      <span className="file-card-icon grid size-9 shrink-0 place-items-center rounded-lg">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-snug font-medium">{name}</span>
        <span className="file-card-meta block truncate text-[12px] leading-snug uppercase tabular-nums">
          {[ext, size ? formatBytes(size) : null].filter(Boolean).join(' · ')}
        </span>
      </span>
      {!editing && <Download className="file-card-meta size-4 shrink-0" aria-hidden />}
    </span>
  );

  return (
    // 쓰기 · 보기 같은 폭 (넓은 화면에서 너무 길어지지 않게)
    <NodeViewWrapper className="my-1.5 max-w-md" contentEditable={false}>
      {editing ? (
        card
      ) : (
        <a href={downloadHref({ src, name, size })} rel="noopener noreferrer nofollow" aria-label={`${name} 내려받기`} className="file-link block">
          {card}
        </a>
      )}
    </NodeViewWrapper>
  );
}
