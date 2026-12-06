import { useQueryClient } from '@tanstack/react-query';
import { ScrollArea } from '@/components/ui/ScrollArea';
import type { Editor, JSONContent } from '@tiptap/react';
import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { ArrowUp, Check, ChevronDown, CircleAlert, FileX, Lock, LogIn, Megaphone, RotateCcw, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Spinner } from '@/components/ui/Spinner';
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { useCan, useMyStatus } from '@/features/stacks/members/api';
import { useStack } from '@/features/stacks/queries';
import type { StackSummary } from '@/features/stacks/types';
import { useHotkey } from '@/hooks/useHotkey';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { discardDraft, postKey, postsKey, publishPost, saveDraft, setPostNotice, useDraft, usePost, useWritableBoards, type Draft, type Post } from './api';
import { EMPTY_DOC, summarize } from './editor/extensions';
import { PostEditor } from './editor/PostEditor';
import { POST_SLASH_ITEMS } from './editor/slash';
import { PageNotice } from './PageNotice';
import { useStackTitle } from '@/hooks/usePageTitle';

/**
 * 글쓰기 (/s/:slug/write?board= · 고치기 /s/:slug/write/:postId).
 * 쓰는 동안 잠깐 멈추면 임시 저장 → 나갔다 와도 이어서. 올리면 그 글로.
 */
export function WritePage() {
  const { stackSlug, postId } = useParams();
  const { data: stack, isPending } = useStack(stackSlug);
  useStackTitle(stack?.name, postId ? '글 고치기' : '글쓰기');
  if (isPending) return null;
  if (!stack || stack.deletionScheduledFor) return <NotFoundPage />;
  // 새 글 ↔ 고치기 · 다른 글 사이에서는 처음부터
  return <Gate key={postId ?? 'new'} stack={stack} postId={postId ?? null} />;
}

function Gate({ stack, postId }: { stack: StackSummary; postId: string | null }) {
  const uid = useUserId();
  const status = useMyStatus(stack.id);
  const post = usePost(postId ?? undefined);
  const draft = useDraft(stack.id, postId);
  const boards = useWritableBoards(stack.id);

  if (!uid)
    return (
      <PageNotice
        icon={<LogIn className="size-5" />}
        title="로그인하면 글을 쓸 수 있어요"
        action={
          <Link to="/login" className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover">
            로그인
          </Link>
        }
      />
    );
  if (status.isPending || (postId && post.isPending) || draft.isPending || boards.isPending) return null;
  if (!status.data?.role)
    return (
      <PageNotice icon={<Users className="size-5" />} title="멤버만 글을 쓸 수 있어요">
        이 Stack 에 가입하면 글을 쓸 수 있어요.
      </PageNotice>
    );
  if (postId && (!post.data || post.data.author.id !== uid))
    return (
      <PageNotice icon={<FileX className="size-5" />} title="고칠 수 없는 글이에요">
        지워졌거나, 내가 쓴 글이 아니에요.
      </PageNotice>
    );
  if (!boards.data?.length)
    return (
      <PageNotice icon={<Lock className="size-5" />} title="글을 쓸 수 있는 게시판이 없어요">
        운영진이 게시판을 만들거나 쓰기 권한을 주면 글을 쓸 수 있어요.
      </PageNotice>
    );
  return <Writer stack={stack} uid={uid} post={post.data ?? null} draft={draft.data ?? null} />;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function Writer({ stack, uid, post, draft }: { stack: StackSummary; uid: string; post: Post | null; draft: Draft | null }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const boards = useWritableBoards(stack.id).data ?? [];

  // 처음 내용: 임시 저장 → 고치는 글 → 빈 글
  const start = useRef({
    boardId: draft?.boardId ?? post?.boardId ?? params.get('board'),
    prefixId: draft ? draft.prefixId : (post?.prefixId ?? null),
    title: draft?.title ?? post?.title ?? '',
    content: draft?.content ?? post?.content ?? EMPTY_DOC,
  }).current;
  const [boardId, setBoardId] = useState<string | null>(boards.some((b) => b.id === start.boardId) ? start.boardId : null);
  const [prefixId, setPrefixId] = useState<string | null>(start.prefixId);
  const [title, setTitle] = useState(start.title);
  const content = useRef<JSONContent>(start.content);
  const editor = useRef<Editor | null>(null);
  const [restored, setRestored] = useState(!!draft);
  const [save, setSave] = useState<SaveState>(draft ? 'saved' : 'idle');
  const [publishing, setPublishing] = useState(false);
  // 올리기 단계: 올리는 중 → 올렸어요 (글이 위로 떠나가는 동안)
  const [sent, setSent] = useState(false);
  const [body, animateBody] = useAnimate<HTMLDivElement>();
  // 공지로 올리기: 게시판 관리 권한이 있을 때만
  const canPin = useCan(stack.id)('manage_boards');
  const [notice, setNotice] = useState(post?.notice ?? false);
  const board = boards.find((b) => b.id === boardId);
  // 말머리는 지금 게시판의 것만 (게시판을 바꾸거나 말머리가 지워지면 비움)
  const prefixes = board?.prefixes ?? [];
  const prefix = prefixes.find((x) => x.id === prefixId) ?? null;

  // ── 임시 저장: 멈추고 1.2초 뒤. 나가면 남은 것 바로 ──
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ boardId, title, prefixId: prefix?.id ?? null });
  latest.current = { boardId, title, prefixId: prefix?.id ?? null };
  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setSave('saving');
    try {
      await saveDraft(stack.id, post?.id ?? null, latest.current.boardId, latest.current.title.slice(0, 150), content.current, latest.current.prefixId);
      setSave((s) => (dirty.current ? s : 'saved'));
    } catch {
      dirty.current = true;
      setSave('error');
    }
  }, [stack.id, post?.id]);
  const touch = () => {
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 1200);
  };
  useEffect(() => () => void flush(), [flush]);
  // 창을 닫으려 할 때 저장 안 된 게 있으면 묻기
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  // ── 올리기 ──
  const pickRef = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);
  const prefixRef = useRef<HTMLButtonElement>(null);
  const [prefixPicking, setPrefixPicking] = useState(false);
  const publish = async () => {
    if (publishing) return;
    const t = title.trim();
    if (!board) {
      setPicking(true);
      return toast('글을 올릴 게시판을 골라 주세요.');
    }
    if (board.prefixRequired && board.prefixes.length > 0 && !prefix) {
      setPrefixPicking(true);
      return toast('이 게시판은 말머리를 골라야 올릴 수 있어요.');
    }
    if (!t) {
      document.querySelector<HTMLTextAreaElement>('[data-post-title]')?.focus();
      return toast('제목을 써 주세요.');
    }
    setPublishing(true);
    window.clearTimeout(timer.current);
    try {
      const { excerpt, hasImage } = summarize(content.current);
      const r = await publishPost({
        stackId: stack.id,
        boardId: board.id,
        title: t,
        content: content.current,
        excerpt,
        hasImage,
        postId: post?.id,
        prefixId: prefix?.id ?? null,
      });
      dirty.current = false;
      if (canPin && notice !== (post?.notice ?? false)) {
        await setPostNotice(r.id, notice).catch((e: Error) => toast(e.message, 'danger'));
      }
      void qc.invalidateQueries({ queryKey: postsKey(stack.id) });
      void qc.invalidateQueries({ queryKey: postKey(r.id) });
      // 쓴 글이 위로 살짝 떠오르며 사라지고, 버튼은 '올렸어요' → 글 화면으로
      setSent(true);
      await animateBody(body.current, { y: -36, opacity: 0, scale: 0.985 }, spring.gentle).then(
        () => undefined,
        () => undefined,
      );
      toast(post ? '글을 고쳤어요.' : '글을 올렸어요.', 'success');
      navigate(`/s/${stack.slug}/p/${r.id}`, { replace: true });
    } catch (e) {
      toast((e as Error).message, 'danger');
      setPublishing(false);
    }
  };
  useHotkey('Enter', () => void publish());
  useHotkey('KeyS', () => {
    dirty.current = true;
    void flush();
  });

  // 임시 저장 버리고 새로 (고치는 글이면 원래 글로)
  const restart = async () => {
    window.clearTimeout(timer.current);
    dirty.current = false;
    try {
      await discardDraft(stack.id, post?.id ?? null);
    } catch (e) {
      return toast((e as Error).message, 'danger');
    }
    const fresh = post
      ? { title: post.title, content: post.content, boardId: post.boardId, prefixId: post.prefixId }
      : { title: '', content: EMPTY_DOC, boardId: params.get('board'), prefixId: null };
    setPrefixId(fresh.prefixId);
    setTitle(fresh.title);
    content.current = fresh.content;
    editor.current?.commands.setContent(fresh.content, { emitUpdate: false });
    setBoardId(boards.some((b) => b.id === fresh.boardId) ? fresh.boardId : null);
    setRestored(false);
    setSave('idle');
  };

  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-1 flex-col px-5 pb-16 sm:px-10 lg:px-16">
      {/* 위: 게시판 · 저장 상태 · 올리기 */}
      <div className="sticky top-0 z-20 -mx-2 flex items-center gap-2 bg-bg/85 px-2 pt-4 pb-3 backdrop-blur-md lg:pt-6">
        <button
          ref={pickRef}
          type="button"
          onClick={() => setPicking((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={picking}
          className={cn(
            'inline-flex h-9 min-w-0 items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors',
            board ? 'border-border text-text hover:border-border-strong' : 'border-dashed border-border-strong text-text-muted hover:text-text',
          )}
        >
          <Swap id={board?.id ?? 'none'} inline>
            <span className="inline-flex min-w-0 items-center gap-2">
              {board && <NamedIcon name={board.icon} className="size-4 shrink-0 text-text-muted" />}
              <span className="truncate">{board?.name ?? '게시판 고르기'}</span>
            </span>
          </Swap>
          <ChevronDown className={cn('size-3.5 shrink-0 text-text-subtle transition-transform', picking && 'rotate-180')} />
        </button>
        <Menu open={picking} onClose={() => setPicking(false)} anchor={pickRef} label="게시판" width={240}>
          <MenuLabel>글을 올릴 게시판</MenuLabel>
          <ScrollArea outerClassName="max-h-72">
            {boards.map((b) => (
              <MenuItem
                key={b.id}
                icon={<NamedIcon name={b.icon} className="size-4" />}
                hint={b.id === boardId ? <Check className="size-3.5 text-accent" /> : undefined}
                onSelect={() => {
                  setBoardId(b.id);
                  setPicking(false);
                  touch();
                }}
              >
                {b.name}
              </MenuItem>
            ))}
          </ScrollArea>
        </Menu>

        {/* 말머리: 이 게시판에 말머리가 있을 때만 */}
        <AnimatePresence initial={false}>
          {prefixes.length > 0 && (
            <motion.div key="prefix" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} transition={spring.snappy}>
              <button
                ref={prefixRef}
                type="button"
                onClick={() => setPrefixPicking((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={prefixPicking}
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] transition-colors',
                  prefix ? 'border-border hover:border-border-strong' : 'border-dashed border-border-strong text-text-muted hover:text-text',
                )}
              >
                <Swap id={prefix?.id ?? 'none'} inline>
                  {prefix ? <PrefixChip prefix={prefix} size="md" /> : <span>말머리{board?.prefixRequired ? '' : ' (선택)'}</span>}
                </Swap>
                <ChevronDown className={cn('size-3.5 shrink-0 text-text-subtle transition-transform', prefixPicking && 'rotate-180')} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <Menu open={prefixPicking && prefixes.length > 0} onClose={() => setPrefixPicking(false)} anchor={prefixRef} label="말머리" width={220}>
          <MenuLabel>말머리</MenuLabel>
          <ScrollArea outerClassName="max-h-72">
            {!board?.prefixRequired && (
              <MenuItem
                hint={!prefix ? <Check className="size-3.5 text-accent" /> : undefined}
                onSelect={() => {
                  setPrefixId(null);
                  setPrefixPicking(false);
                  touch();
                }}
              >
                <span className="text-text-muted">말머리 없음</span>
              </MenuItem>
            )}
            {prefixes.map((x) => (
              <MenuItem
                key={x.id}
                hint={x.id === prefix?.id ? <Check className="size-3.5 text-accent" /> : undefined}
                onSelect={() => {
                  setPrefixId(x.id);
                  setPrefixPicking(false);
                  touch();
                }}
              >
                <PrefixChip prefix={x} size="md" />
              </MenuItem>
            ))}
          </ScrollArea>
        </Menu>

        {canPin && (
          <Tooltip label={notice ? '공지로 올려요 (목록 맨 위에 고정)' : '공지로 올리기'} side="bottom">
            <button
              type="button"
              aria-label="공지로 올리기"
              aria-pressed={notice}
              onClick={() => setNotice((v) => !v)}
              className={cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] transition-colors',
                notice ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              )}
            >
              {/* 켜지면 체크 표시 (색만 바뀌면 켜졌는지 헷갈려서) */}
              <Swap id={notice ? 'on' : 'off'} inline>
                {notice ? <Check className="size-4" strokeWidth={2.5} /> : <Megaphone className="size-4" />}
              </Swap>
              <span className="hidden sm:inline">공지</span>
            </button>
          </Tooltip>
        )}

        <div className="mr-2 ml-auto">
          <SaveStatus state={save} />
        </div>

        <Tooltip label={post ? '고친 내용 올리기' : '글 올리기'} shortcut="Ctrl Enter" side="bottom">
          <PublishButton
            phase={sent ? 'sent' : publishing ? 'sending' : 'idle'}
            ready={!!board && !!title.trim() && !(board.prefixRequired && board.prefixes.length > 0 && !prefix)}
            editing={!!post}
            onClick={() => void publish()}
          />
        </Tooltip>
      </div>

      {/* 올리면 이 부분이 위로 떠나감 */}
      <div ref={body}>
        {/* 이어 쓰는 중 안내 */}
        <AnimatePresence initial={false}>
          {restored && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={spring.smooth}
              className="overflow-hidden"
            >
              <div className="mt-1 mb-2 flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-[13px] text-text-muted">
                <span className="min-w-0 flex-1 truncate">임시 저장한 글을 이어서 쓰고 있어요.</span>
                <button
                  type="button"
                  onClick={() => void restart()}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <RotateCcw className="size-3" />
                  {post ? '원래 글로' : '새로 쓰기'}
                </button>
                <button
                  type="button"
                  onClick={() => setRestored(false)}
                  className="h-7 shrink-0 rounded-md px-2 text-[12px] text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                >
                  닫기
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 제목 */}
        <TitleInput
          value={title}
          onChange={(v) => {
            setTitle(v);
            touch();
          }}
          onEnter={() => editor.current?.commands.focus('start')}
        />

        {/* 내용 */}
        <div className="mt-4">
          <PostEditor
            stackId={stack.id}
            uid={uid}
            initial={start.content}
            slashItems={POST_SLASH_ITEMS}
            onReady={(e) => (editor.current = e)}
            onChange={(doc) => {
              content.current = doc;
              touch();
            }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * 올리기 버튼: 둥근 알약 + 오른쪽 동그라미 화살표.
 * 쓸 준비(게시판 · 제목 · 필요한 말머리)가 되면 포인트 색, 아니면 옅게 (눌러도 무엇이 빠졌는지 알려 줌).
 * 누르면 올리는 중(빙글) → 올렸어요(체크)
 */
function PublishButton({ phase, ready, editing, onClick }: { phase: 'idle' | 'sending' | 'sent'; ready: boolean; editing: boolean; onClick: () => void }) {
  const on = ready || phase !== 'idle';
  const label = phase === 'sent' ? (editing ? '고쳤어요' : '올렸어요') : phase === 'sending' ? (editing ? '고치는 중' : '올리는 중') : editing ? '고치기' : '올리기';
  return (
    <motion.button
      layout
      type="button"
      onClick={onClick}
      disabled={phase !== 'idle'}
      aria-busy={phase === 'sending' || undefined}
      whileTap={phase === 'idle' ? { scale: 0.96 } : undefined}
      transition={spring.snappy}
      style={{ borderRadius: 999 }}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-2 pr-1 pl-4 text-[14px] font-semibold transition-colors duration-200',
        on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-text-muted hover:text-text',
        on && phase === 'idle' && 'hover:bg-accent-hover',
      )}
    >
      <motion.span layout="position" transition={spring.snappy}>
        <Swap id={label} inline>
          <span className="whitespace-nowrap">{label}</span>
        </Swap>
      </motion.span>
      <motion.span
        layout="position"
        transition={spring.snappy}
        className={cn('grid size-7 place-items-center rounded-full transition-colors duration-200', on ? 'bg-on-accent/15' : 'bg-bg/70')}
      >
        <Swap id={phase} inline>
          {phase === 'sending' ? (
            <Spinner className="size-3.5" />
          ) : phase === 'sent' ? (
            <Check className="size-4" strokeWidth={2.6} />
          ) : (
            <ArrowUp className="size-4" strokeWidth={2.4} />
          )}
        </Swap>
      </motion.span>
    </motion.button>
  );
}

/** 큰 제목 칸 (줄이 길면 늘어남, Enter 는 내용으로) */
function TitleInput({ value, onChange, onEnter }: { value: string; onChange: (v: string) => void; onEnter: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  useEffect(() => {
    if (!value) ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <textarea
      ref={ref}
      data-post-title
      rows={1}
      value={value}
      maxLength={150}
      placeholder="제목"
      aria-label="제목"
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          onEnter();
        }
      }}
      className="mt-4 w-full resize-none overflow-hidden bg-transparent text-[28px] leading-tight font-bold tracking-tight outline-none placeholder:text-text-subtle/60 sm:text-[32px]"
    />
  );
}

function SaveStatus({ state }: { state: SaveState }) {
  const view =
    state === 'saving'
      ? {
          icon: <span className="size-3 animate-spin rounded-full border-2 border-text-subtle border-t-transparent" />,
          text: '저장 중',
          cls: 'text-text-subtle',
        }
      : state === 'saved'
        ? { icon: <Check className="size-3.5" />, text: '임시 저장됨', cls: 'text-text-subtle' }
        : state === 'error'
          ? { icon: <CircleAlert className="size-3.5" />, text: '저장하지 못했어요', cls: 'text-danger' }
          : null;
  return (
    <div className="min-w-0 text-[12px]" aria-live="polite">
      <Swap id={state} inline>
        {view ? (
          <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', view.cls)}>
            {view.icon}
            <span className="hidden sm:inline">{view.text}</span>
          </span>
        ) : (
          <span />
        )}
      </Swap>
    </div>
  );
}
