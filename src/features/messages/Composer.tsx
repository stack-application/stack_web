import type { Editor, JSONContent } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, Check, Paperclip, Pencil, Reply, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/IconButton';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { uploadMessageImage } from '@/features/posts/api';
import { dropAutoTrailing, summarize } from '@/features/posts/editor/extensions';
import { PostEditor } from '@/features/posts/editor/PostEditor';
import { slashFile } from '@/features/posts/editor/slash';
import { uploadMessageFile, type FileAttrs } from '@/features/posts/files';
import { PostContent } from '@/features/posts/PostContent';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/* 메시지 · Stack 채팅방이 같이 쓰는 입력 칸 · 내용 보기 */

/** 입력 칸: Enter 보내기 · Shift+Enter 줄바꿈 · 내용만큼 늘어남 (5줄까지) */
/** 빈 문서인지 (글자도 사진도 없음) */
const isEmptyDoc = (d: JSONContent) => {
  const { excerpt, hasImage } = summarize(d);
  return !excerpt && !hasImage;
};
const EMPTY: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

/**
 * 입력 칸: 댓글과 같은 블록 에디터 (서식 · 목록 · 인용 · 코드 · 사진 · 링크, '/' 메뉴)
 * Enter 보내기 · Shift+Enter 줄바꿈 (목록 · 코드 블록 안에서는 Enter 가 원래대로). 길어지면 칸 안에서 스크롤
 */
export function Composer({
  disabled,
  me,
  replying,
  onCancelReply,
  onTyping,
  onSend,
  upload,
  uploadFile,
  placeholder = '메시지 보내기',
  offText = '차단한 사람이에요. 차단을 풀면 메시지를 보낼 수 있어요.',
  editing = null,
  onCancelEdit,
  onEdit,
}: {
  disabled: boolean;
  me: string;
  /** 답장할 메시지 (누구 · 무슨 말) */
  replying: { name: string; text: string } | null;
  onCancelReply: () => void;
  /** 쓰는 중인지 상대에게 알림 */
  onTyping: (typing: boolean) => void;
  onSend: (body: string, content: JSONContent) => Promise<void>;
  /** 사진 · 파일 올리는 곳 (기본: 메시지 저장소 — Stack 채팅방은 그 Stack 저장소) */
  upload?: (file: File) => Promise<{ src: string; width: number; height: number }>;
  uploadFile?: (file: File) => Promise<FileAttrs>;
  placeholder?: string;
  /** 못 쓸 때 칸 대신 보이는 말 */
  offText?: string;
  /** 고치는 중인 내 메시지 (칸에 그 내용이 들어가고, 보내면 고침) */
  editing?: { id: string; content: JSONContent; text: string } | null;
  onCancelEdit?: () => void;
  onEdit?: (id: string, body: string, content: JSONContent) => Promise<void>;
}) {
  const doc = useRef<JSONContent>(EMPTY);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const editor = useRef<Editor | null>(null);
  const send = async () => {
    if (busy || disabled || isEmptyDoc(doc.current)) return;
    const content = trimTrailing(dropAutoTrailing(doc.current));
    const { excerpt, hasImage } = summarize(content);
    const body = (excerpt || (hasImage ? '(사진)' : '')).slice(0, 2000);
    setBusy(true);
    setRestore(null);
    onTyping(false);
    // 칸은 바로 비움 (보내는 동안에도 다음 말을 쓸 수 있게). 실패하면 되돌림
    doc.current = EMPTY;
    setEmpty(true);
    setRound((n) => n + 1);
    try {
      if (editing && onEdit) await onEdit(editing.id, body, content);
      else await onSend(body, content);
    } catch (e) {
      doc.current = content;
      setEmpty(false);
      setRound((n) => n + 1);
      setRestore(content);
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  // 실패했을 때 다시 넣을 내용 (고치기를 시작할 때도 그 메시지 내용)
  const [restore, setRestore] = useState<JSONContent | null>(null);
  // 고치기 시작 · 취소: 칸 내용을 그 메시지로 / 비움
  const editingId = editing?.id ?? null;
  const firstEdit = useRef(true);
  useEffect(() => {
    // 처음 그릴 때는 그대로 (칸에 바로 포커스가 가지 않게)
    if (firstEdit.current) {
      firstEdit.current = false;
      if (!editingId) return;
    }
    if (editingId && editing) {
      doc.current = editing.content;
      setRestore(editing.content);
      setEmpty(false);
    } else {
      doc.current = EMPTY;
      setRestore(null);
      setEmpty(true);
    }
    setRound((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);
  return (
    // 구분선 없이 아래에 떠 있는 한 줄 칸: [사진] 글 [보내기]. 칸 높이 44 = 버튼 32 + 위아래 6
    <div className="shrink-0 px-3 pt-1 pb-3 lg:px-5 lg:pb-4" data-composer>
      {/* 고치는 중: 어떤 메시지인지 (X 로 취소) */}
      <AnimatePresence initial={false}>
        {editing && !disabled && (
          <motion.div
            key="edit"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring.smooth}
            className="overflow-hidden"
          >
            <div className="mb-1.5 flex items-center gap-2 rounded-2xl bg-surface px-3 py-2">
              <Pencil className="size-4 shrink-0 text-accent" />
              <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
                <span className="block truncate font-semibold text-text">메시지 고치기</span>
                <span className="block truncate text-text-muted">{editing.text}</span>
              </div>
              <IconButton aria-label="고치기 취소" onClick={onCancelEdit} className="size-7 shrink-0 text-text-subtle">
                <X className="size-3.5" />
              </IconButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* 답장: 누구의 무슨 말에 답하는지 (X 로 취소) */}
      <AnimatePresence initial={false}>
        {replying && !editing && !disabled && (
          <motion.div
            key="reply"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring.smooth}
            className="overflow-hidden"
          >
            <div className="mb-1.5 flex items-center gap-2 rounded-2xl bg-surface px-3 py-2">
              <Reply className="size-4 shrink-0 text-accent" />
              <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
                <Swap id={`${replying.name}:${replying.text}`}>
                  <span className="block truncate font-semibold text-text">{replying.name === '나' ? '나에게 답장' : `${replying.name}님에게 답장`}</span>
                  <span className="block truncate text-text-muted">{replying.text}</span>
                </Swap>
              </div>
              <IconButton aria-label="답장 취소" onClick={onCancelReply} className="size-7 shrink-0 text-text-subtle">
                <X className="size-3.5" />
              </IconButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Swap id={disabled ? 'off' : 'on'}>
        {disabled ? (
          <p className="rounded-[22px] bg-surface py-3 text-center text-[13px] text-text-subtle">{offText}</p>
        ) : (
          <div
            data-editor-box
            className="flex cursor-text items-end gap-1 rounded-[22px] border border-border bg-surface p-1.5 transition-colors duration-150 focus-within:border-border-strong"
          >
            {/* 첨부: 사진은 사진으로, 문서 · 압축 · 소리 · 영상은 파일로 */}
            <Tooltip label="사진 · 파일 첨부" side="top">
              <IconButton aria-label="사진 · 파일 첨부" onClick={() => editor.current && slashFile.get(editor.current)?.()} className="size-8 shrink-0 rounded-full text-text-subtle hover:text-text">
                <Paperclip className="size-[18px]" />
              </IconButton>
            </Tooltip>
            <ScrollArea outerClassName="min-w-0 flex-1 max-h-[180px]" className="px-1 py-1 [&_.post-content]:text-[14.5px] [&_.post-content]:leading-6">
              <PostEditor
                key={round}
                variant="comment"
                stackId=""
                uid={me}
                initial={restore ?? EMPTY}
                placeholder={placeholder}
                autoFocus={round > 0}
                enterSubmits
                upload={upload ?? ((f) => uploadMessageImage(me, f))}
                uploadFile={uploadFile ?? ((f) => uploadMessageFile(me, f))}
                files
                onReady={(e) => (editor.current = e)}
                onSubmit={() => void send()}
                onChange={(d) => {
                  doc.current = d;
                  const blank = isEmptyDoc(d);
                  setEmpty(blank);
                  onTyping(!blank);
                }}
              />
            </ScrollArea>
            {/* 쓸 게 있으면 포인트 색, 비었으면 옅게 (흐리게 비치는 포인트 색 대신) */}
            <motion.button
              type="button"
              aria-label={editing ? '고친 내용 저장' : '보내기'}
              disabled={empty || busy}
              onClick={() => void send()}
              whileTap={{ scale: 0.9 }}
              transition={spring.snappy}
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-150',
                empty ? 'bg-surface-2 text-text-subtle' : 'bg-accent text-on-accent hover:bg-accent-hover',
              )}
            >
              {editing ? <Check className="size-4" strokeWidth={2.4} /> : <ArrowUp className="size-4" strokeWidth={2.4} />}
            </motion.button>
          </div>
        )}
      </Swap>
    </div>
  );
}

/** 말풍선 안 블록 내용 (댓글 보기 틀 · 글자색은 말풍선을 따라감) */
export function MessageContent({ doc }: { doc: JSONContent }) {
  return (
    <div className="message-content">
      <PostContent doc={doc} variant="comment" files />
    </div>
  );
}

/** 서식 · 목록 · 사진 없이 문단 글자만인지 (그러면 블록 없이 보냄) */
export function isPlain(d: JSONContent): boolean {
  return (d.content ?? []).every((n) => n.type === 'paragraph' && (n.content ?? []).every((t) => t.type === 'hardBreak' || (t.type === 'text' && !t.marks?.length)));
}
const NL = String.fromCharCode(10);
/** 끝에 남은 빈 문단 빼기 (목록에서 빠져나오며 생긴 빈 줄 등) */
function trimTrailing(d: JSONContent): JSONContent {
  const content = [...(d.content ?? [])];
  while (content.length > 1 && content[content.length - 1]!.type === 'paragraph' && !(content[content.length - 1]!.content ?? []).length) content.pop();
  return { ...d, content };
}
/** 문단 글자 그대로 (줄바꿈 살려서) */
export function plainText(d: JSONContent) {
  return (d.content ?? [])
    .map((p) => (p.content ?? []).map((t) => (t.type === 'hardBreak' ? NL : (t.text ?? ''))).join(''))
    .join(NL)
    .trim()
    .slice(0, 2000);
}

/** 글자만 보낸 메시지 → 에디터 문서 (줄마다 문단) */
export function textToDoc(text: string): JSONContent {
  const lines = text.split(NL);
  return { type: 'doc', content: lines.map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })) };
}
