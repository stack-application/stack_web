import type { Editor } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bold,
  ChevronDown,
  Heading2,
  ImageIcon,
  Italic,
  LayoutGrid,
  List,
  ListChecks,
  ListOrdered,
  Paperclip,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { slashFile, slashGallery, slashImage, type SlashItem } from './slash';

/**
 * 손가락 기기용 글쓰기 도구 (글 · 홈 · 환영 메시지): 쓰는 동안 키보드 바로 위에 붙어 있음.
 * '+' → '/' 메뉴와 같은 블록 목록, 나머지는 자주 쓰는 것 바로 (사진 · 갤러리 · 굵게 · 목록 …).
 * 버튼을 눌러도 에디터 포커스(키보드)가 그대로 있게 누르는 순간의 기본 동작을 막음.
 */
export function MobileToolbar({ editor, items, files }: { editor: Editor; items: SlashItem[]; files: boolean }) {
  const [focused, setFocused] = useState(editor.isFocused);
  const [sheet, setSheet] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  // 에디터 글 칸에 포커스가 있는 동안 보임 (글 칸 DOM 의 포커스로 — 블록 안 입력 칸으로 옮겨도 그대로).
  // 선택이 바뀌면 다시 그림 (켜진 서식 표시)
  useEffect(() => {
    const dom = editor.view.dom;
    let blurTimer = 0;
    const onIn = () => {
      window.clearTimeout(blurTimer);
      setFocused(true);
    };
    // 도구 버튼을 누르는 사이 잠깐 포커스가 빠져도 닫히지 않게 조금 기다림
    const onOut = () => {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (!dom.contains(document.activeElement)) {
          setFocused(false);
          setSheet(false);
        }
      }, 150);
    };
    dom.addEventListener('focusin', onIn);
    dom.addEventListener('focusout', onOut);
    editor.on('transaction', rerender);
    return () => {
      window.clearTimeout(blurTimer);
      dom.removeEventListener('focusin', onIn);
      dom.removeEventListener('focusout', onOut);
      editor.off('transaction', rerender);
    };
  }, [editor]);

  // 키보드 바로 위에 (보이는 화면의 아래 끝). 매 프레임 바뀔 수 있어 React 상태 대신 DOM 에 바로
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !focused) return;
    const place = () => {
      const el = barRef.current;
      if (!el) return;
      const bottom = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
      el.style.transform = `translateY(${-bottom}px)`;
    };
    place();
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
    };
  }, [focused]);

  const run = (f: () => void) => {
    f();
    setSheet(false);
  };
  const at = () => editor.state.selection.from;
  const pick = (item: SlashItem) => run(() => item.run(editor, { from: at(), to: at() }));
  const has = (id: string) => items.some((i) => i.id === id);
  const c = () => editor.chain().focus();

  return (
    // 바깥: 키보드 위로 옮기는 자리 (transform 을 직접), 안쪽: 나타남 · 사라짐 애니메이션
    <div ref={barRef} className="pointer-events-none fixed inset-x-0 bottom-0 z-[90]">
      <AnimatePresence>
        {focused && (
          <motion.div
            className="pointer-events-auto border-t border-border bg-surface/95 backdrop-blur-md"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={spring.snappy}
            // 버튼을 눌러도 에디터에서 포커스가 빠지지 않게 (키보드가 내려가지 않게)
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) e.preventDefault();
            }}
            data-mobile-toolbar
          >
            {/* '+': 블록 목록 (위로 펼침) */}
            <AnimatePresence initial={false}>
              {sheet && (
                <motion.div
                  key="sheet"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={spring.smooth}
                  className="overflow-hidden border-b border-border"
                >
                  <ScrollArea outerClassName="max-h-[min(42dvh,320px)]" className="p-2">
                    <div className="grid grid-cols-4 gap-1">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => pick(item)}
                          className="flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-center transition-colors active:bg-surface-2"
                        >
                          <span className="grid size-9 place-items-center rounded-lg border border-border bg-bg text-text">
                            <item.icon className="size-[18px]" />
                          </span>
                          <span className="line-clamp-1 text-[11.5px] text-text-muted">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </ScrollArea>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex h-12 items-center gap-0.5 px-1.5">
              <Tool label={sheet ? '블록 목록 닫기' : '블록 넣기'} icon={sheet ? X : Plus} on={sheet} accent onClick={() => setSheet((v) => !v)} />
              <span className="mx-1 h-6 w-px shrink-0 bg-border" />
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
                {has('image') && <Tool label="사진" icon={ImageIcon} onClick={() => run(() => slashImage.get(editor)?.())} />}
                {has('gallery') && <Tool label="갤러리" icon={LayoutGrid} onClick={() => run(() => slashGallery.get(editor)?.())} />}
                {files && has('file') && <Tool label="파일" icon={Paperclip} onClick={() => run(() => slashFile.get(editor)?.())} />}
                <Sep />
                <Tool label="굵게" icon={Bold} on={editor.isActive('bold')} onClick={() => run(() => c().toggleBold().run())} />
                <Tool label="기울임" icon={Italic} on={editor.isActive('italic')} onClick={() => run(() => c().toggleItalic().run())} />
                <Tool label="취소선" icon={Strikethrough} on={editor.isActive('strike')} onClick={() => run(() => c().toggleStrike().run())} />
                <Sep />
                <Tool
                  label="제목"
                  icon={Heading2}
                  on={editor.isActive('heading', { level: 2 })}
                  onClick={() => run(() => c().toggleHeading({ level: 2 }).run())}
                />
                <Tool label="목록" icon={List} on={editor.isActive('bulletList')} onClick={() => run(() => c().toggleBulletList().run())} />
                <Tool label="번호 목록" icon={ListOrdered} on={editor.isActive('orderedList')} onClick={() => run(() => c().toggleOrderedList().run())} />
                {editor.schema.nodes.taskList && (
                  <Tool label="할 일 목록" icon={ListChecks} on={editor.isActive('taskList')} onClick={() => run(() => c().toggleTaskList().run())} />
                )}
                <Tool label="인용" icon={Quote} on={editor.isActive('blockquote')} onClick={() => run(() => c().toggleBlockquote().run())} />
                <Sep />
                <Tool label="되돌리기" icon={Undo2} disabled={!editor.can().undo()} onClick={() => run(() => c().undo().run())} />
                <Tool label="다시 하기" icon={Redo2} disabled={!editor.can().redo()} onClick={() => run(() => c().redo().run())} />
              </div>
              <span className="mx-1 h-6 w-px shrink-0 bg-border" />
              <Tool
                label="키보드 내리기"
                icon={ChevronDown}
                onClick={() => {
                  // 바로 포커스를 뺌 (에디터의 blur 명령은 다음 프레임에 빼서 늦음)
                  (editor.view.dom as HTMLElement).blur();
                  window.getSelection()?.removeAllRanges();
                  setSheet(false);
                  setFocused(false);
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Sep() {
  return <span className="mx-0.5 h-5 w-px shrink-0 bg-border/70" />;
}

function Tool({
  label,
  icon: Icon,
  on = false,
  accent = false,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  on?: boolean;
  accent?: boolean;
  disabled?: boolean;
  onClick: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on || undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-35',
        accent ? (on ? 'bg-surface-2 text-text' : 'bg-accent text-on-accent') : on ? 'bg-accent/15 text-accent' : 'text-text-muted active:bg-surface-2',
      )}
    >
      <Icon className="size-[18px]" />
    </button>
  );
}
