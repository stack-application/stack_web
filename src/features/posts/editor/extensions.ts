import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import TextAlign from '@tiptap/extension-text-align';
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import type { Extensions, JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { isOriginalImageUrl, isPostMediaUrl } from '../api';
import { cleanFileName, isFileUrl } from '../files';
import { BLOCK_EXTENSIONS } from './blocks';
import { FileBlock } from './blocks/FileBlock';
import { calloutIcon, calloutTone } from './blocks/Callout';
import { isAlign, isBgColor, isTextColor } from './colors';
import { isSafeHref } from './safe';
import { HANDLE_RE, Mention, UUID_RE } from './mention';
import { cleanPollAttrs } from './blocks/Poll';
import { cleanGalleryImages, Gallery } from './blocks/Gallery';

export { isSafeHref };

const linkOptions = (editable: boolean) => ({
  openOnClick: !editable,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: 'https',
  protocols: ['http', 'https', 'mailto'],
  isAllowedUri: (url: string) => isSafeHref(url),
  HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
});
/** 사진 폭 (글 칸 폭의 %, 10~99 — 없으면 원래대로). 끌어서 바꿈 (ImageResize) */
export const isImageSize = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 10 && v < 100;
const PostImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      size: {
        default: null,
        parseHTML: (el) => {
          const n = Number(el.getAttribute('data-size'));
          return isImageSize(n) ? n : null;
        },
        // 정렬(text-align) style 과 합쳐짐
        renderHTML: (a) => (isImageSize(a.size) ? { 'data-size': String(a.size), style: `width: ${a.size}%` } : {}),
      },
      // 올렸던 그대로의 원본 주소 (크게 보기의 '원본 내려받기')
      original: {
        default: null,
        parseHTML: (el) => {
          const v = el.getAttribute('data-original');
          return isOriginalImageUrl(v) ? v : null;
        },
        renderHTML: (a) => (isOriginalImageUrl(a.original) ? { 'data-original': a.original } : {}),
      },
    };
  },
});
const imageExt = () => PostImage.configure({ inline: false, allowBase64: false, HTMLAttributes: { loading: 'lazy', decoding: 'async', 'data-zoomable': '' } });

/** 댓글에서 쓰는 것만 (블록 · 글자 모양). 보기 전에 이 밖의 것은 뺌 */
export const COMMENT_NODES = new Set(['doc', 'paragraph', 'text', 'hardBreak', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'image', 'gallery', 'mention']);
/** 메시지: 댓글 틀 + 파일 (댓글에는 파일 없음), @부르기는 없음 (1:1 대화라서) */
export const MESSAGE_NODES = new Set([...[...COMMENT_NODES].filter((n) => n !== 'mention'), 'file']);
export const COMMENT_MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);

/** 댓글 · 메시지 에디터 · 보기: 글보다 단출하게 (글 · 목록 · 인용 · 코드 · 사진 · 기본 서식 · 링크, 메시지는 파일도 — 어느 것을 남길지는 sanitizeDoc 이 거름) */
export function commentExtensions({ editable, placeholder = '' }: { editable: boolean; placeholder?: string }): Extensions {
  return [
    StarterKit.configure({
      heading: false,
      horizontalRule: false,
      link: linkOptions(editable),
      codeBlock: { HTMLAttributes: { spellcheck: 'false' } },
      dropcursor: { color: 'var(--c-accent)', width: 2 },
      // 끝에 표 · 사진이 오면 뒤에 쓸 수 있게 빈 줄을 붙여 주는 것 — 쓸 때만 (보기에서는 쓴 그대로)
      trailingNode: editable ? {} : false,
    }),
    imageExt(),
    // 사진 여러 장을 한 번에 올리면 갤러리로 묶임
    Gallery,
    FileBlock,
    Mention,
    ...(editable ? [Placeholder.configure({ placeholder, showOnlyWhenEditable: true, includeChildren: false })] : []),
  ];
}

/** 글 내용 블록 (쓰기 · 읽기가 같은 틀을 써야 똑같이 보임) */
export function baseExtensions({ editable, extra = [] }: { editable: boolean; extra?: Extensions }): Extensions {
  return [
    ...BLOCK_EXTENSIONS,
    Mention,
    ...extra,
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: !editable,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: 'https',
        protocols: ['http', 'https', 'mailto'],
        isAllowedUri: (url) => isSafeHref(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
      codeBlock: { HTMLAttributes: { spellcheck: 'false' } },
      dropcursor: { color: 'var(--c-accent)', width: 2 },
      // 끝에 표 · 사진이 오면 뒤에 쓸 수 있게 빈 줄을 붙여 주는 것 — 쓸 때만 (보기에서는 쓴 그대로)
      trailingNode: editable ? {} : false,
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight,
    // 글자 색 · 배경 색 (정해진 색만 — colors.ts)
    TextStyle,
    Color,
    BackgroundColor,
    // 정렬: 글 · 제목 · 사진 (Ctrl+Shift+L/E/R)
    TextAlign.configure({ types: ['heading', 'paragraph', 'image'], alignments: ['left', 'center', 'right'] }),
    imageExt(),
    ...(editable
      ? [
          Placeholder.configure({
            showOnlyCurrent: true,
            includeChildren: false,
            placeholder: ({ node }) =>
              node.type.name === 'heading'
                ? `제목 ${node.attrs.level}`
                : node.type.name === 'detailsSummary'
                  ? '토글 제목'
                  : node.type.name === 'paragraph'
                    ? "글을 쓰거나 '/' 를 눌러 블록을 넣어요"
                    : '',
          }),
        ]
      : []),
  ];
}

/**
 * 읽기 전에 안전하게: 우리 저장소가 아닌 사진 · 허용하지 않는 링크는 뺌.
 * only 를 주면 그 블록 · 글자 모양만 남김 (댓글)
 */
export function sanitizeDoc(doc: JSONContent, only?: { nodes: Set<string>; marks: Set<string> }): JSONContent {
  const walk = (n: JSONContent): JSONContent | null => {
    if (only && n.type && !only.nodes.has(n.type)) return null;
    if (only && n.marks) n = { ...n, marks: n.marks.filter((m) => only.marks.has(m.type)) };
    if (n.type === 'image' && !isPostMediaUrl(n.attrs?.src)) return null;
    // 갤러리: 우리 저장소 사진만 (하나도 없으면 뺌)
    if (n.type === 'gallery') {
      const images = cleanGalleryImages(n.attrs?.images);
      return images.length ? { type: 'gallery', attrs: { images } } : null;
    }
    // 투표: id · 질문 · 선택지가 알맞은 것만
    if (n.type === 'poll') {
      const attrs = cleanPollAttrs(n.attrs);
      return attrs ? { type: 'poll', attrs } : null;
    }
    // @부르기: 사람 id · 아이디 · 이름이 알맞을 때만 (아니면 이름 글자로)
    if (n.type === 'mention') {
      const id = n.attrs?.id;
      const handle = n.attrs?.handle;
      // eslint-disable-next-line no-control-regex
      const label = typeof n.attrs?.label === 'string' ? n.attrs.label.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40) : '';
      if (typeof id !== 'string' || !UUID_RE.test(id) || typeof handle !== 'string' || !HANDLE_RE.test(handle) || !label)
        return label ? { type: 'text', text: `@${label}` } : null;
      return { type: 'mention', attrs: { id, handle, label } };
    }
    // 파일: 우리 저장소 주소만, 이름 · 크기는 알맞은 값만
    if (n.type === 'file') {
      if (!isFileUrl(n.attrs?.src)) return null;
      const size = n.attrs?.size;
      return {
        type: 'file',
        attrs: {
          src: n.attrs!.src,
          name: cleanFileName(typeof n.attrs?.name === 'string' ? n.attrs.name : ''),
          size: typeof size === 'number' && Number.isInteger(size) && size >= 0 && size <= 1e10 ? size : 0,
        },
      };
    }
    // 사진 크기: 자리를 미리 잡는 데만 씀 (속성으로 들어가므로 알맞은 숫자만)
    if (n.type === 'image' && n.attrs) {
      const size = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 10000 ? v : null);
      const width = size(n.attrs.width);
      const height = size(n.attrs.height);
      n = { ...n, attrs: { ...n.attrs, width: width && height ? width : null, height: width && height ? height : null, size: isImageSize(n.attrs.size) ? n.attrs.size : null, original: isOriginalImageUrl(n.attrs.original) ? n.attrs.original : null } };
    }
    // 정렬 · 색은 정해진 값만 (그대로 style 로 들어가므로)
    if (n.attrs && 'textAlign' in n.attrs && n.attrs.textAlign != null && !isAlign(n.attrs.textAlign)) n = { ...n, attrs: { ...n.attrs, textAlign: null } };
    if (n.marks?.some((m) => m.type === 'textStyle'))
      n = {
        ...n,
        marks: n.marks.map((m) =>
          m.type !== 'textStyle'
            ? m
            : {
                ...m,
                attrs: {
                  ...m.attrs,
                  color: isTextColor(m.attrs?.color) ? m.attrs!.color : null,
                  backgroundColor: isBgColor(m.attrs?.backgroundColor) ? m.attrs!.backgroundColor : null,
                },
              },
        ),
      };
    // 홈 블록: 배너 사진은 우리 저장소 것만, 링크는 허용한 것만
    if (n.type === 'banner') {
      const slides = (Array.isArray(n.attrs?.slides) ? n.attrs.slides : [])
        .filter((x: { src?: unknown }) => isPostMediaUrl(x?.src))
        .map((x: { src: string; href?: unknown }) => ({ src: x.src, href: typeof x.href === 'string' && isSafeHref(x.href) ? x.href : '' }));
      return { ...n, attrs: { ...n.attrs, slides } };
    }
    // 표 칸: 합친 수 · 열 폭은 숫자만, 배경 색은 정해진 색만
    if (n.type === 'tableCell' || n.type === 'tableHeader') {
      const int = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max ? v : 1);
      const colwidth =
        Array.isArray(n.attrs?.colwidth) && n.attrs.colwidth.every((w: unknown) => Number.isFinite(w) && (w as number) > 0 && (w as number) < 4000)
          ? n.attrs.colwidth
          : null;
      n = {
        ...n,
        attrs: {
          ...n.attrs,
          colspan: int(n.attrs?.colspan, 100),
          rowspan: int(n.attrs?.rowspan, 500),
          colwidth,
          background: isBgColor(n.attrs?.background) ? n.attrs!.background : null,
          align: isAlign(n.attrs?.align) ? n.attrs!.align : null,
          valign: ['top', 'middle', 'bottom'].includes(n.attrs?.valign) ? n.attrs!.valign : null,
        },
      };
    }
    if (n.type === 'callout') n = { ...n, attrs: { ...n.attrs, tone: calloutTone(n.attrs?.tone), icon: calloutIcon(n.attrs?.icon) } };
    if (n.type === 'linkCard' && !(typeof n.attrs?.href === 'string' && isSafeHref(n.attrs.href))) return null;
    // Stack 정보 블록: 정해진 항목 이름만
    if (n.type === 'stackInfo') {
      const keys = ['desc', 'stats', 'owner', 'join', 'activity', 'button'];
      const show = String(n.attrs?.show ?? '').split(',').filter((k) => keys.includes(k));
      n = { ...n, attrs: { show: show.join(',') } };
    }
    if (n.type === 'linkButton') {
      const href = typeof n.attrs?.href === 'string' && isSafeHref(n.attrs.href) ? n.attrs.href : '';
      return { ...n, attrs: { ...n.attrs, href } };
    }
    const marks = n.marks?.filter((m) => m.type !== 'link' || (typeof m.attrs?.href === 'string' && isSafeHref(m.attrs.href)));
    const content = n.content?.map(walk).filter((x): x is JSONContent => !!x);
    return { ...n, ...(n.marks ? { marks } : {}), ...(n.content ? { content } : {}) };
  };
  return walk(doc) ?? { type: 'doc', content: [] };
}

/** 목록에 보일 요약 · 사진 여부 */
export function summarize(doc: JSONContent) {
  let text = '';
  let hasImage = false;
  const walk = (n: JSONContent) => {
    if (n.type === 'image' || n.type === 'gallery') hasImage = true;
    // 파일만 올려도 비지 않게 · 목록 미리보기 · 기기 알림에서 무슨 파일인지 보이게
    if (n.type === 'file' && typeof n.attrs?.name === 'string') text += ` [파일] ${n.attrs.name} `;
    if (n.type === 'mention' && typeof n.attrs?.label === 'string') text += `@${n.attrs.label}`;
    if (n.type === 'poll' && typeof n.attrs?.question === 'string') text += ` [투표] ${n.attrs.question} `;
    if (n.type === 'text' && n.text) text += n.text;
    n.content?.forEach(walk);
    if (n.type && n.type !== 'text' && n.type !== 'doc' && n.type !== 'mention') text += ' ';
  };
  walk(doc);
  return { excerpt: text.replace(/\s+/g, ' ').trim().slice(0, 300), hasImage };
}

/**
 * 에디터가 스스로 붙인 끝 빈 줄 빼기: 마지막이 표 · 사진 같은 블록이면 뒤에 쓸 수 있게 빈 줄 하나를 붙임 (trailingNode).
 * 쓴 사람이 넣은 빈 줄과 구분하려고, 글이 아닌 블록 바로 뒤의 빈 줄 하나만 뺀다 (저장할 때 · 보여 줄 때)
 */
export function dropAutoTrailing(doc: JSONContent): JSONContent {
  const blocks = doc.content ?? [];
  const last = blocks[blocks.length - 1];
  const prev = blocks[blocks.length - 2];
  const empty = last?.type === 'paragraph' && !last.content?.length && !last.attrs?.textAlign;
  if (!empty || !prev || prev.type === 'paragraph' || prev.type === 'heading') return doc;
  return { ...doc, content: blocks.slice(0, -1) };
}

export const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };
