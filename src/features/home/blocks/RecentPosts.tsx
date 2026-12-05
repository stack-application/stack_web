import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ChevronRight, ImageIcon } from 'lucide-react';
import { Link } from 'react-router';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { usePosts } from '@/features/posts/api';
import { useBoards } from '@/features/stacks/boards/api';
import { findPrefix, PrefixChip } from '@/features/stacks/boards/PrefixChip';
import { SPECIALS } from '@/features/widgets/boards/boardsConfig';
import { useSignals } from '@/features/widgets/links';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { Select } from '@/components/ui/Select';
import { cn } from '@/lib/cn';
import { useBlockCtx } from '@/features/posts/editor/blocks/context';

const COUNTS = [3, 5, 8, 10];

/** 새 글: 고른 게시판(또는 전체 · 인기 글)의 최근 글 몇 개 */
export const RecentPosts = Node.create({
  name: 'recentPosts',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      board: { default: 'all', parseHTML: (el) => el.getAttribute('data-board') ?? 'all', renderHTML: (a) => ({ 'data-board': a.board }) },
      count: { default: 5, parseHTML: (el) => Number(el.getAttribute('data-count') ?? 5), renderHTML: (a) => ({ 'data-count': a.count }) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-recent-posts]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-recent-posts': '' })],
  addNodeView: () => ReactNodeViewRenderer(RecentPostsView),
});

function RecentPostsView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const ctx = useBlockCtx();
  const target = String(node.attrs.board ?? 'all');
  const count = Number(node.attrs.count ?? 5);
  const editing = editor.isEditable;
  const { data: boardData } = useBoards(ctx?.stackId);
  const boards = boardData?.boards ?? [];
  const board = boards.find((b) => b.id === target);
  const special = SPECIALS.find((s) => s.id === target && (s.id === 'all' || s.id === 'popular'));
  // 공지도 함께 (게시판 목록처럼 맨 위 고정 칸이 없으니 빼지 않음)
  const list = usePosts(ctx?.stackId ?? '', ctx && (board || special) ? target : null, '', null, true);
  const posts = (list.data?.pages[0] ?? []).slice(0, count);
  const title = board?.name ?? special?.label ?? '새 글';
  // 더 보기: 목록에서 이 게시판으로
  const more = () => ctx && useSignals.getState().setBoard(`${ctx.stackId}:boards`, target);

  return (
    <NodeViewWrapper className="my-4" contentEditable={false}>
      <section className={cn('rounded-xl border border-border transition-shadow', selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg')}>
        <header className="flex items-center gap-2 border-b border-border px-4 py-3">
          <span className="grid shrink-0 place-items-center text-text-muted">
            {board ? <NamedIcon name={board.icon} className="size-4" /> : special ? <special.icon className="size-4" /> : null}
          </span>
          <h3 className="mt-0 min-w-0 flex-1 truncate text-[15px] font-semibold tracking-tight">{title}</h3>
          {editing ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <Select
                label="보여 줄 게시판"
                menuLabel="보여 줄 글"
                value={target}
                onChange={(board) => updateAttributes({ board })}
                options={[
                  ...SPECIALS.filter((s) => s.id === 'all' || s.id === 'popular').map((s) => ({
                    value: s.id as string,
                    label: s.label,
                    icon: <s.icon className="size-4" />,
                  })),
                  ...boards.map((b, i) => ({ value: b.id, label: b.name, icon: <NamedIcon name={b.icon} className="size-4" />, separated: i === 0 })),
                ]}
              />
              <Select
                label="글 개수"
                value={count}
                onChange={(n) => updateAttributes({ count: n })}
                options={COUNTS.map((n) => ({ value: n, label: `${n}개` }))}
                width={120}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={more}
              className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md pr-1 pl-2 text-[12px] text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
            >
              더 보기
              <ChevronRight className="size-3.5" />
            </button>
          )}
        </header>
        <ul className={cn('mt-0 list-none py-1.5 pl-0', editing && 'pointer-events-none')}>
          {list.isPending && ctx && (board || special) ? (
            Array.from({ length: Math.min(count, 3) }, (_, k) => (
              <li key={k} className="px-4 py-2">
                <span className="block h-4 w-2/3 animate-pulse rounded bg-surface-2" />
              </li>
            ))
          ) : posts.length === 0 ? (
            <li className="px-4 py-6 text-center text-[13px] text-text-subtle">아직 글이 없어요</li>
          ) : (
            posts.map((p) => (
              <li key={p.id}>
                <Link
                  to={`/s/${ctx?.slug}/p/${p.id}`}
                  className="flex items-center gap-3 px-4 py-2 text-[14px] text-text no-underline transition-colors hover:bg-surface-2/60"
                >
                  <PrefixChip prefix={findPrefix(boards, p.boardId, p.prefixId)} />
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  {p.hasImage && <ImageIcon className="size-3.5 shrink-0 text-text-subtle" aria-label="사진 있음" />}
                  {p.comments > 0 && <span className="shrink-0 text-[12px] font-medium text-accent tabular-nums">[{p.comments}]</span>}
                  <span className="shrink-0 text-[12px] text-text-subtle tabular-nums">{formatPostDate(p.createdAt, 'relative')}</span>
                </Link>
              </li>
            ))
          )}
        </ul>
      </section>
    </NodeViewWrapper>
  );
}
