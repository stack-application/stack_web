import type { Editor, Extensions, JSONContent } from '@tiptap/react';
import { EditorContent, useEditor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { BubbleMenu, type BubbleMenuProps } from '@tiptap/react/menus';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Ban, Bold, Code, Italic, Link2, Rows3, Strikethrough, Underline, X } from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { IMAGE_ACCEPT } from '@/components/image/loadImage';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { uploadPostImage, type UploadedImage } from '../api';
import { FILE_ACCEPT, isImageFile, uploadPostFile, type FileAttrs } from '../files';
import { BlockHandle } from './BlockHandle';
import { BlockPick, blockMenu, pickedBlocks } from './blockPick';
import { BlockContext, useBlockCtx } from './blocks/context';
import { bgColor, COLOR_NAME, isBgColor, isTextColor, PALETTE, textColor } from './colors';
import { baseExtensions, COMMENT_MARKS, COMMENT_NODES, commentExtensions, MESSAGE_NODES, dropAutoTrailing, isSafeHref, sanitizeDoc } from './extensions';
import { COMMENT_SLASH_ITEMS, MESSAGE_SLASH_ITEMS, SLASH_ITEMS, SlashCommand, slashFile, slashGallery, slashImage, SlashMenu, type SlashItem } from './slash';
import { MobileToolbar } from './MobileToolbar';
import { ImageResize } from './ImageResize';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { GALLERY_MAX, uploadImages } from './blocks/Gallery';
import { TableMenu } from './TableMenu';
import { MentionMenu, MentionSuggest } from './mention';

/**
 * 노션처럼 쓰는 에디터.
 * - '/' 블록 메뉴 · 마크다운 단축키(#, -, 1., [], >, ```, ---) · 블록 왼쪽 손잡이(끌기 · 누르면 메뉴) · + 로 아래에 블록
 * - 글자를 고르면 서식 도구 (굵게 · 기울임 · 밑줄 · 취소선 · 코드 · 글자 색 · 배경 색 · 링크)
 * - 사진: '/' 사진, 붙여넣기, 끌어 놓기 (올리는 동안 표시)
 */
export function PostEditor({
  stackId,
  uid,
  initial,
  onChange,
  onReady,
  extensions,
  slashItems,
  variant = 'post',
  placeholder,
  onSubmit,
  autoFocus = false,
  upload: uploadImage,
  uploadFile,
  files,
  enterSubmits = false,
  mentions,
}: {
  stackId: string;
  uid: string;
  initial: JSONContent;
  onChange: (doc: JSONContent) => void;
  onReady?: (editor: Editor) => void;
  /** 더 넣을 블록 (홈 블록 등) · 그 블록까지 든 '/' 메뉴 */
  extensions?: Extensions;
  slashItems?: SlashItem[];
  /** comment: 댓글용으로 단출하게 (손잡이 · 표 · 색 없음, '/' 메뉴도 몇 개만) */
  variant?: 'post' | 'comment';
  placeholder?: string;
  /** Ctrl(⌘) + Enter */
  onSubmit?: () => void;
  autoFocus?: boolean;
  /** 사진 올리는 방법 (기본: 이 Stack 의 글 사진). 메시지처럼 Stack 이 없는 곳에서 바꿔 끼움 */
  upload?: (file: File) => Promise<UploadedImage>;
  /** 파일 올리는 방법 (기본: 이 Stack 의 글 파일). 메시지에서 바꿔 끼움 */
  uploadFile?: (file: File) => Promise<FileAttrs>;
  /** 파일 블록 (기본: 글 · 홈은 켬, 댓글은 끔. 메시지는 켬) */
  files?: boolean;
  /** 채팅처럼 Enter 로 보내기 (Shift+Enter 줄바꿈, 목록 · 코드 블록 안에서는 원래대로) */
  enterSubmits?: boolean;
  /** '@' 로 사람 부르기 (기본: 글 · 홈 · 댓글은 켬, 메시지는 끔) */
  mentions?: boolean;
}) {
  const comment = variant === 'comment';
  const allowFiles = files ?? !comment;
  const allowMentions = mentions ?? !(comment && allowFiles);
  const mentionExt = allowMentions ? [MentionSuggest.configure({ stackId })] : [];
  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const enterSubmitsRef = useRef(enterSubmits);
  enterSubmitsRef.current = enterSubmits;
  const fileRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  // 블록(배너 사진 올리기 등)이 쓰는 정보. 홈처럼 위에서 주소(slug)를 주면 그대로
  const parent = useBlockCtx();
  const ctx = { stackId, uid, slug: parent?.slug ?? '', uploadImage };
  const [uploading, setUploading] = useState(0);
  const coarse = useMediaQuery('(pointer: coarse)');
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  /**
   * 올리기: 사진은 사진 블록, 나머지(문서 · 압축 · 소리 · 영상)는 파일 블록.
   * 여러 개면 3개씩 함께 올리고, 다 올라가면 고른 순서대로 한 번에 넣음 (실패한 것만 빠짐)
   */
  const upload = async (editor: Editor, files: File[], at?: number) => {
    if (!files.length) return false;
    setUploading((n) => n + files.length);
    const one = async (f: File): Promise<JSONContent | null> => {
      try {
        // 파일 블록이 없는 곳(댓글)은 사진만
        if (!isImageFile(f) && !allowFiles) throw new Error('여기에는 사진만 올릴 수 있어요.');
        return isImageFile(f)
          ? // 크기도 같이 저장: 보는 쪽에서 사진을 받기 전에 자리를 비율대로 잡아 둠 (불러오며 아래 글이 밀리지 않게)
            { type: 'image', attrs: await (uploadImage ? uploadImage(f) : uploadPostImage(stackId, uid, f)) }
          : { type: 'file', attrs: await (uploadFile ? uploadFile(f) : uploadPostFile(stackId, uid, f)) };
      } catch (e) {
        toast((e as Error).message, 'danger');
        return null;
      } finally {
        setUploading((n) => n - 1);
      }
    };
    const results: (JSONContent | null)[] = new Array(files.length).fill(null);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        results[i] = await one(files[i]!);
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
    const blocks = groupImages(
      editor,
      results.filter((b): b is JSONContent => !!b),
    );
    if (blocks.length && !editor.isDestroyed) insertBlocks(editor, blocks, at);
    return true;
  };

  /** 갤러리: 고른 사진을 함께 올려 한 묶음으로 넣음 (최대 GALLERY_MAX 장) */
  const uploadGallery = async (editor: Editor, files: File[]) => {
    if (files.length > GALLERY_MAX) toast(`갤러리에는 사진을 ${GALLERY_MAX}장까지 넣을 수 있어요.`, 'danger');
    const pick = files.slice(0, GALLERY_MAX);
    setUploading((n) => n + pick.length);
    const images = await uploadImages(
      pick,
      (f) => (uploadImage ? uploadImage(f) : uploadPostImage(stackId, uid, f)),
      () => setUploading((n) => n - 1),
    );
    if (images.length && !editor.isDestroyed) insertBlocks(editor, [{ type: 'gallery', attrs: { images } }]);
  };

  const editor = useEditor({
    extensions: comment
      ? [...commentExtensions({ editable: true, placeholder }), SlashCommand.configure({ items: slashItems ?? (allowFiles ? MESSAGE_SLASH_ITEMS : COMMENT_SLASH_ITEMS) }), ...mentionExt]
      : [...baseExtensions({ editable: true, extra: extensions }), slashItems ? SlashCommand.configure({ items: slashItems }) : SlashCommand, BlockPick, ...mentionExt],
    // 저장된 내용도 정해진 모양만 (색 · 정렬 · 주소, 댓글은 댓글에서 쓰는 것만)
    content: sanitizeDoc(initial, comment ? { nodes: allowFiles ? MESSAGE_NODES : COMMENT_NODES, marks: COMMENT_MARKS } : undefined),
    immediatelyRender: true,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: comment
        ? { class: 'post-content comment-content outline-none', 'aria-label': '댓글 내용' }
        : // 왼쪽 손잡이 자리까지 에디터 영역으로 (거기에 마우스를 올려도 손잡이가 뜨게).
          // 손가락이 기본인 기기는 화면 여백만큼만 (손잡이가 화면 밖으로 나가지 않게, 글은 제목과 같은 줄에서 시작)
          // 아래로 넉넉한 높이: 마지막 줄 아래 빈 곳을 눌러도 에디터 안이라 바로 커서가 감
          { class: 'post-content outline-none min-h-[45vh] -ml-16 pl-16 pb-16 pointer-coarse:-ml-5 pointer-coarse:pl-5', 'aria-label': '글 내용' },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && submitRef.current) {
          event.preventDefault();
          submitRef.current();
          return true;
        }
        // 채팅: Enter 보내기 (한글 조합 중 · Shift · 목록 · 코드 블록 · '/' 메뉴가 열려 있으면 원래대로)
        const ed = editorRef.current;
        if (
          enterSubmitsRef.current &&
          event.key === 'Enter' &&
          !event.shiftKey &&
          !event.isComposing &&
          submitRef.current &&
          ed &&
          !ed.isActive('listItem') &&
          !ed.isActive('taskItem') &&
          !ed.isActive('codeBlock') &&
          !document.querySelector('[data-slash-menu]')
        ) {
          event.preventDefault();
          submitRef.current();
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        if (!files.length || !editorRef.current) return false;
        void upload(editorRef.current, files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = [...(event.dataTransfer?.files ?? [])];
        if (!files.length || !editorRef.current) return false;
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        event.preventDefault();
        void upload(editorRef.current, files, pos);
        return true;
      },
    },
    // 저장할 내용에는 에디터가 스스로 붙인 끝 빈 줄을 넣지 않음
    onUpdate: ({ editor }) => changeRef.current(dropAutoTrailing(editor.getJSON())),
  });
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;

  // 에디터를 감싼 상자(data-editor-box)의 빈 곳(여백 · 버튼 줄 옆)을 눌러도 에디터로 포커스
  useEffect(() => {
    if (!editor) return;
    const box = editor.view.dom.closest<HTMLElement>('[data-editor-box]');
    if (!box) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (editor.view.dom.contains(t) || t.closest('button, a, input, textarea, select, [role="menu"], [role="dialog"], [contenteditable="true"]')) return;
      e.preventDefault();
      editor.commands.focus('end');
    };
    box.addEventListener('mousedown', onDown);
    return () => box.removeEventListener('mousedown', onDown);
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    onReady?.(editor);
    // '/' 사진 → 파일 고르기
    slashImage.set(editor, () => fileRef.current?.click());
    // '/' 갤러리 → 사진 여러 장 고르기 (글 · 홈에서만 — 댓글 · 메시지 '/' 메뉴에는 없음)
    slashGallery.set(editor, () => galleryRef.current?.click());
    // '/' 파일 · 바깥의 첨부 버튼(메시지) → 아무 파일 고르기
    if (allowFiles) slashFile.set(editor, () => attachRef.current?.click());
    return () => {
      slashImage.delete(editor);
      slashGallery.delete(editor);
      slashFile.delete(editor);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  if (!editor) return null;
  return (
    <BlockContext.Provider value={ctx}>
      <div className="relative">
        {!comment && <BlockHandle editor={editor} />}

        <Toolbar editor={editor} colors={!comment} />
        {!comment && <TableMenu editor={editor} />}
        {/* 사진을 고르면 양옆 손잡이로 크기 바꾸기 */}
        {!comment && <ImageResize editor={editor} />}
        <EditorContent editor={editor} />
        <SlashMenu editor={editor} />
        {/* 손가락 기기: 키보드 위 글쓰기 도구 ('/' 를 치기 어려워서 — 블록 넣기 · 사진 · 서식) */}
        {!comment && coarse && <MobileToolbar editor={editor} items={slashItems ?? SLASH_ITEMS} files={allowFiles} />}
        {allowMentions && <MentionMenu editor={editor} />}

        <input
          ref={fileRef}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) void upload(editor, files);
          }}
        />

        <input
          ref={galleryRef}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) void uploadGallery(editor, files);
          }}
        />

        <input
          ref={attachRef}
          type="file"
          accept={`${FILE_ACCEPT},${IMAGE_ACCEPT}`}
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) void upload(editor, files);
          }}
        />

        {/* 사진 · 파일 올리는 중 */}
        <AnimatePresence>
          {uploading > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={spring.snappy}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-[12px] text-text-muted"
            >
              <span className="size-3 animate-spin rounded-full border-2 border-text-subtle border-t-transparent" />
              {uploading}개 올리는 중
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </BlockContext.Provider>
  );
}

const BUBBLE_OPTIONS = { placement: 'top', offset: 8 } as const;
/**
 * 한 번에 올린 사진이 2장 이상이면 갤러리 하나로 묶음 (20장씩, 첫 사진 자리에). 파일은 그대로.
 * 갤러리를 못 쓰는 에디터면 그대로 사진 블록들
 */
function groupImages(editor: Editor, blocks: JSONContent[]): JSONContent[] {
  const images = blocks.filter((b) => b.type === 'image');
  if (images.length < 2 || !editor.schema.nodes.gallery) return blocks;
  const galleries: JSONContent[] = [];
  for (let i = 0; i < images.length; i += GALLERY_MAX)
    galleries.push({
      type: 'gallery',
      attrs: { images: images
          .slice(i, i + GALLERY_MAX)
          .map((b) => ({ src: b.attrs!.src, width: b.attrs!.width ?? null, height: b.attrs!.height ?? null, ...(b.attrs!.original ? { original: b.attrs!.original } : {}) })) },
    });
  const first = blocks.indexOf(images[0]!);
  const rest = blocks.filter((b) => b.type !== 'image');
  return [...rest.slice(0, first), ...galleries, ...rest.slice(first)];
}

/**
 * 올린 사진 · 파일 블록들을 커서 자리(또는 at)에 넣고, 커서를 바로 아래 줄로.
 * 블록이 통째로 골라진 채로 넣거나 남겨 두면 다음에 넣는 것이 그 블록을 덮어써서 하나만 남음.
 */
function insertBlocks(editor: Editor, blocks: JSONContent[], at?: number) {
  const sel = editor.state.selection;
  const pos = at ?? (sel instanceof NodeSelection ? sel.to : undefined);
  const chain = editor.chain().focus();
  (pos !== undefined ? chain.insertContentAt(pos, blocks) : chain.insertContent(blocks)).run();
  const now = editor.state.selection;
  if (!(now instanceof NodeSelection)) return;
  const after = now.to;
  if (editor.state.doc.resolve(after).nodeAfter?.isTextblock) editor.commands.setTextSelection(after + 1);
  else editor.chain().insertContentAt(after, { type: 'paragraph' }).setTextSelection(after + 1).run();
}

/** 글자를 골랐을 때만 (블록 하나를 통째로 고른 때 · 여러 칸 고른 때 · 코드 블록 안에서는 안 뜸). 매번 새로 만들지 않게 밖에 둠 */
const showToolbar: NonNullable<BubbleMenuProps['shouldShow']> = ({ editor: e, state }) =>
  !state.selection.empty &&
  !(state.selection instanceof NodeSelection) &&
  !(state.selection instanceof CellSelection) &&
  e.isEditable &&
  !e.isActive('codeBlock');

/** 글자를 고르면 뜨는 서식 도구 */
function Toolbar({ editor, colors = true }: { editor: Editor; colors?: boolean }) {
  const [linking, setLinking] = useState(false);
  const [picking, setPicking] = useState(false);
  // 고른 글자의 서식(굵게 · 색 등)이 바뀌면 버튼 상태도 바로
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    // 'transaction' 이 아니라 내용 · 선택이 바뀔 때만 (서식 도구가 자리 맞추며 보내는 것까지 받으면 끝없이 다시 그림)
    editor.on('update', bump);
    editor.on('selectionUpdate', bump);
    return () => {
      editor.off('update', bump);
      editor.off('selectionUpdate', bump);
    };
  }, [editor]);
  // 서식 도구가 닫히면(글자 선택 해제) 색 고르기도 처음으로
  useEffect(() => {
    const off = () => editor.state.selection.empty && setPicking(false);
    editor.on('selectionUpdate', off);
    return () => {
      editor.off('selectionUpdate', off);
    };
  }, [editor]);
  const [href, setHref] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const openLink = () => {
    setHref(editor.getAttributes('link').href ?? '');
    setLinking(true);
    requestAnimationFrame(() => input.current?.focus());
  };
  const applyLink = () => {
    const v = href.trim();
    const url = v && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? `https://${v}` : v;
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else if (isSafeHref(url)) editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    else return toast('http:// 또는 https:// 주소만 넣을 수 있어요.', 'danger');
    setLinking(false);
  };

  return (
    <BubbleMenu
      editor={editor}
      options={BUBBLE_OPTIONS}
      shouldShow={showToolbar}
      className="z-[110] flex items-center gap-0.5 rounded-xl border border-border-strong bg-surface p-1 shadow-[0_12px_32px_rgb(0_0_0/0.3)]"
    >
      {picking ? (
        <ColorPanel editor={editor} onClose={() => setPicking(false)} />
      ) : linking ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            applyLink();
          }}
        >
          <input
            ref={input}
            value={href}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setLinking(false)}
            placeholder="https://"
            aria-label="링크 주소"
            className="h-8 w-56 rounded-lg bg-bg px-2.5 text-[13px] outline-none"
          />
          <button type="submit" className="h-8 rounded-lg bg-accent px-2.5 text-[12px] font-medium text-on-accent hover:bg-accent-hover">
            적용
          </button>
          <button
            type="button"
            aria-label="닫기"
            onClick={() => setLinking(false)}
            className="grid size-8 place-items-center rounded-lg text-text-subtle hover:bg-surface-2"
          >
            <X className="size-3.5" />
          </button>
        </form>
      ) : (
        <>
          <Mark on={editor.isActive('bold')} label="굵게" keys="Ctrl B" onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold className="size-4" />
          </Mark>
          <Mark on={editor.isActive('italic')} label="기울임" keys="Ctrl I" onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic className="size-4" />
          </Mark>
          <Mark on={editor.isActive('underline')} label="밑줄" keys="Ctrl U" onClick={() => editor.chain().focus().toggleUnderline().run()}>
            <Underline className="size-4" />
          </Mark>
          <Mark on={editor.isActive('strike')} label="취소선" onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough className="size-4" />
          </Mark>
          <Mark on={editor.isActive('code')} label="코드" keys="Ctrl E" onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code className="size-4" />
          </Mark>
          {colors && <ColorButton editor={editor} onOpen={() => setPicking(true)} />}
          <span className="mx-0.5 h-5 w-px bg-border" />
          <Mark on={editor.isActive('link')} label="링크" keys="Ctrl K" onClick={openLink}>
            <Link2 className="size-4" />
          </Mark>
          <BlocksButton editor={editor} />
        </>
      )}
    </BubbleMenu>
  );
}

/** 여러 블록을 골랐을 때: 고른 블록들을 한 번에 바꾸는 블록 메뉴 (정렬 · 바꾸기 · 색 · 옮기기 · 삭제) */
function BlocksButton({ editor }: { editor: Editor }) {
  const count = blockMenu.has(editor) ? pickedBlocks(editor.state).length : 0;
  return (
    <AnimatePresence initial={false}>
      {count > 1 && (
        <motion.span
          className="flex items-center overflow-hidden"
          initial={{ opacity: 0, width: 0 }}
          animate={{ opacity: 1, width: 'auto' }}
          exit={{ opacity: 0, width: 0 }}
          transition={spring.snappy}
        >
          <span className="mx-0.5 h-5 w-px shrink-0 bg-border" />
          <Tooltip label="고른 블록 한 번에 바꾸기" side="top">
            <button
              type="button"
              aria-label={`블록 ${count}개 한 번에 바꾸기`}
              aria-haspopup="menu"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => blockMenu.get(editor)?.(e.currentTarget)}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium whitespace-nowrap text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              <Rows3 className="size-4" />
              <span>
                블록 <AnimatedNumber value={count} />개
              </span>
            </button>
          </Tooltip>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Mark({ on, label, keys, onClick, children }: { on: boolean; label: string; keys?: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip label={label} shortcut={keys} side="top">
      <button
        type="button"
        aria-label={label}
        aria-pressed={on}
        onClick={onClick}
        className={cn(
          'grid size-8 place-items-center rounded-lg transition-colors',
          on ? 'bg-surface-2 text-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text',
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** 색 버튼: 지금 글자 색 · 배경 색을 '가' 로 보여 줌 */
function ColorButton({ editor, onOpen }: { editor: Editor; onOpen: () => void }) {
  const { color, backgroundColor } = editor.getAttributes('textStyle') as { color?: string; backgroundColor?: string };
  const on = isTextColor(color) || isBgColor(backgroundColor);
  return (
    <Tooltip label="글자 · 배경 색" side="top">
      <button
        type="button"
        aria-label="글자 · 배경 색"
        aria-haspopup="true"
        onClick={onOpen}
        className={cn('grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface-2', on ? 'text-text' : 'text-text-muted hover:text-text')}
      >
        <span
          className="grid size-5 place-items-center rounded text-[13px] leading-none font-semibold"
          style={{ color: isTextColor(color) ? color : undefined, background: isBgColor(backgroundColor) ? backgroundColor : undefined }}
        >
          가
        </span>
      </button>
    </Tooltip>
  );
}

/** 색 고르기 (서식 도구 안에서 바뀜): 글자 색 · 배경 색 */
function ColorPanel({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const { color, backgroundColor } = editor.getAttributes('textStyle') as { color?: string; backgroundColor?: string };
  const swatch = 'grid size-7 place-items-center rounded-md border transition-[border-color,transform] duration-150 hover:scale-105';
  return (
    <motion.div className="w-[336px] p-1" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={spring.snappy}>
      <div className="mb-1 flex items-center gap-1">
        <button
          type="button"
          aria-label="서식 도구로"
          onClick={onClose}
          className="grid size-7 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <span className="text-[12px] font-medium text-text-muted">글자 색</span>
      </div>
      <div className="flex flex-wrap gap-1 px-1">
        <Tooltip label="기본" side="top">
          <button
            type="button"
            aria-label="글자 색: 기본"
            aria-pressed={!isTextColor(color)}
            onClick={() => editor.chain().focus().unsetColor().run()}
            className={cn(swatch, 'text-[13px] font-semibold text-text', !isTextColor(color) ? 'border-accent' : 'border-border')}
          >
            가
          </button>
        </Tooltip>
        {PALETTE.map((c) => (
          <Tooltip key={c} label={COLOR_NAME[c]} side="top">
            <button
              type="button"
              aria-label={`글자 색: ${COLOR_NAME[c]}`}
              aria-pressed={color === textColor(c)}
              onClick={() => editor.chain().focus().setColor(textColor(c)).run()}
              className={cn(swatch, 'text-[13px] font-semibold', color === textColor(c) ? 'border-accent' : 'border-border')}
              style={{ color: textColor(c) }}
            >
              가
            </button>
          </Tooltip>
        ))}
      </div>
      <p className="mt-2.5 mb-1 px-1 text-[12px] font-medium text-text-muted">배경 색</p>
      <div className="flex flex-wrap gap-1 px-1 pb-0.5">
        <Tooltip label="없음" side="top">
          <button
            type="button"
            aria-label="배경 색: 없음"
            aria-pressed={!isBgColor(backgroundColor)}
            onClick={() => editor.chain().focus().unsetBackgroundColor().run()}
            className={cn(swatch, 'text-text-subtle', !isBgColor(backgroundColor) ? 'border-accent' : 'border-border')}
          >
            <Ban className="size-3.5" />
          </button>
        </Tooltip>
        {PALETTE.map((c) => (
          <Tooltip key={c} label={COLOR_NAME[c]} side="top">
            <button
              type="button"
              aria-label={`배경 색: ${COLOR_NAME[c]}`}
              aria-pressed={backgroundColor === bgColor(c)}
              onClick={() => editor.chain().focus().setBackgroundColor(bgColor(c)).run()}
              className={cn(swatch, backgroundColor === bgColor(c) ? 'border-accent' : 'border-border')}
              style={{ background: bgColor(c) }}
            />
          </Tooltip>
        ))}
      </div>
    </motion.div>
  );
}
