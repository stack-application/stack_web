import type { ReactNode, Ref } from 'react';
import { Link, useMatch } from 'react-router';
import { useMyStatus } from '@/features/stacks/members/api';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { useBoards, useCanWriteBoard } from '@/features/stacks/boards/api';
import { cn } from '@/lib/cn';
import { firstPick, readBoardsConfig } from '../boards/boardsConfig';
import { safeUrl } from '@/lib/url';
import { useLinkedSource, useSignals } from '../links';
import type { WidgetRow } from '../types';
import { readButtonConfig, type ButtonConfig } from './buttonConfig';

const SIZE: Record<ButtonConfig['size'], string> = { sm: 'px-3.5 gap-1.5 text-[13px]', md: 'px-4 gap-2 text-[15px]', lg: 'px-5 gap-2.5 text-[16px]' };
/** 높이는 놓인 칸에 맞춰 이 사이 */
const HEIGHT: Record<ButtonConfig['size'], [number, number]> = { sm: [30, 40], md: [34, 48], lg: [40, 56] };
const ICON: Record<ButtonConfig['size'], string> = { sm: 'size-4', md: 'size-[18px]', lg: 'size-5' };
const LOOK: Record<ButtonConfig['look'], string> = {
  accent: 'bg-accent text-on-accent enabled:hover:bg-accent-hover',
  neutral: 'border border-border bg-surface-2 text-text enabled:hover:border-border-strong',
  outline: 'border border-border-strong text-text enabled:hover:bg-surface-2',
  soft: 'bg-accent-soft text-accent enabled:hover:brightness-110',
};

/**
 * 버튼: 글쓰기 (연결된 게시판 목록이 고른 게시판 또는 정한 게시판) · 링크 열기.
 * 글쓰기는 글쓰기 화면으로 (못 쓰면 이유를 툴팁으로).
 */
export function ButtonWidget({ widget, measureRef }: { widget: WidgetRow; measureRef?: Ref<HTMLDivElement> }) {
  const c = readButtonConfig(widget.config);
  const uid = useUserId();
  const { data } = useBoards(widget.stack_id);
  const source = useLinkedSource(widget, 'inBoard', 'board');
  const signal = useSignals((s) => (source ? s.board[source.id] : undefined));
  const boards = data?.boards ?? [];
  const boardId =
    c.action !== 'write' ? null : c.boardSource === 'board' ? c.boardId : source ? (signal ?? firstPick(readBoardsConfig(source.config), boards)) : null;
  const board = boardId && boardId !== 'all' ? boards.find((b) => b.id === boardId) : undefined;
  const canWrite = useCanWriteBoard(board?.id).data;
  const member = !!useMyStatus(c.action === 'write' ? widget.stack_id : undefined).data?.role;
  // 사이드바는 Stack 화면 바깥(앱 틀)에 있어서 주소에서 직접
  const slug = useMatch('/s/:stackSlug/*')?.params.stackSlug;

  const [hMin, hMax] = HEIGHT[c.size];
  const height = `clamp(${hMin}px, 100cqh, ${hMax}px)`;
  const label = c.label.trim() || (c.action === 'write' ? '글쓰기' : '열기');
  const className = cn(
    'inline-flex shrink-0 items-center justify-center font-semibold transition-[background-color,border-color,filter] duration-150 disabled:cursor-not-allowed disabled:opacity-60',
    SIZE[c.size],
    LOOK[c.look],
    c.fullWidth && 'w-full',
  );
  const content: ReactNode = (
    <>
      {c.showIcon && c.icon && <NamedIcon name={c.icon} className={ICON[c.size]} />}
      <span className="truncate">{label}</span>
    </>
  );

  let button: ReactNode;
  if (c.action === 'link') {
    const href = safeUrl(c.linkUrl);
    button = href ? (
      <a
        href={href}
        target={c.linkNewTab ? '_blank' : undefined}
        rel={c.linkNewTab ? 'noopener noreferrer' : undefined}
        className={className}
        style={{ borderRadius: c.radius, height }}
      >
        {content}
      </a>
    ) : (
      <Tooltip label="아직 연결된 곳이 없어요" side="top" className={cn(c.fullWidth && 'w-full')}>
        <button type="button" disabled className={className} style={{ borderRadius: c.radius, height }}>
          {content}
        </button>
      </Tooltip>
    );
  } else {
    // 글쓰기: 고른 게시판이 있으면 그 게시판으로 (전체 글 등에서는 쓰는 화면에서 고름). 못 누르면 이유를 알려 줌
    const why = !uid
      ? '로그인하면 글을 쓸 수 있어요'
      : !member
        ? '멤버만 글을 쓸 수 있어요'
        : board && canWrite === false
          ? '이 게시판에는 글을 쓸 수 없어요'
          : null;
    button = why ? (
      <Tooltip label={why} side="top" className={cn(c.fullWidth && 'w-full')}>
        <button type="button" disabled className={className} style={{ borderRadius: c.radius, height }}>
          {content}
        </button>
      </Tooltip>
    ) : (
      <Link to={`/s/${slug}/write${board ? `?board=${board.id}` : ''}`} className={className} style={{ borderRadius: c.radius, height }}>
        {content}
      </Link>
    );
  }

  return (
    <div
      className={cn(
        'relative flex size-full items-center [container-type:size]',
        c.align === 'left' ? 'justify-start' : c.align === 'right' ? 'justify-end' : 'justify-center',
      )}
    >
      {/* 높이 재기: 가장 작은 높이만큼만 */}
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0" style={{ height: hMin }} />
      <div className={cn('flex', c.fullWidth ? 'w-full' : 'max-w-full')}>{button}</div>
    </div>
  );
}
