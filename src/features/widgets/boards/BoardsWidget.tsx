import { LayoutGroup, motion } from 'motion/react';
import { LayoutList } from 'lucide-react';
import { useEffect, useId, type ReactNode, type Ref } from 'react';
import { NamedIcon } from '@/features/icons/NamedIcon';
import { useBoards, useBoardsRealtime, type Board } from '@/features/stacks/boards/api';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { useSignals } from '../links';
import { useUserId } from '@/features/auth/session';
import { useHomeEntry } from '@/features/home/api';
import type { WidgetRow } from '../types';
import { firstPick, readBoardsConfig, visibleBoards, visibleSpecials, type BoardsConfig } from './boardsConfig';

const SIZE: Record<BoardsConfig['size'], { row: string; text: string; icon: string }> = {
  sm: { row: 'h-9 px-3 gap-2.5', text: 'text-[13px]', icon: 'size-3.5' },
  md: { row: 'h-10 px-3 gap-3', text: 'text-[14px]', icon: 'size-4' },
  lg: { row: 'h-12 px-3.5 gap-3', text: 'text-[15px]', icon: 'size-[18px]' },
};

/**
 * 게시판 목록: 그룹별 게시판. 누르면 고른 게시판이 바뀌고,
 * 이 위젯에 연결된 글 목록 위젯이 그 게시판의 글을 보여 준다 (게시판은 위젯으로만 봄)
 */
export function BoardsWidget({ widget, measureRef }: { widget: WidgetRow; measureRef?: Ref<HTMLDivElement> }) {
  const c = readBoardsConfig(widget.config);
  const { data } = useBoards(widget.stack_id);
  useBoardsRealtime(widget.stack_id);
  const picked = useSignals((s) => s.board[widget.id]);
  const groupId = useId();
  const signedIn = !!useUserId();
  // 홈: 꾸며져 있거나 꾸밀 수 있는 사람에게 맨 위에
  const home = useHomeEntry(widget.stack_id);
  const specials = visibleSpecials(c, signedIn, home.show);

  const all = data?.boards ?? [];
  const boards = visibleBoards(c, all);
  const groups = (data?.groups ?? []).filter((g) => boards.some((b) => b.groupId === g.id));
  const ungrouped = boards.filter((b) => !b.groupId || !groups.some((g) => g.id === b.groupId));
  // 고른 것 (처음엔 전체 글 또는 첫 게시판). 연결된 글 목록 위젯이 이걸 보여 줌
  const current = picked && (specials.some((x) => x.id === picked) || boards.some((b) => b.id === picked)) ? picked : firstPick(c, all);
  // 고른 것이 사라지면(게시판 삭제 · 홈 없앰 · 설정 변경) 처음 것으로. 사용자가 고른 게 아니라 조용히
  useEffect(() => {
    if (data && home.ready && picked !== undefined && picked !== current) useSignals.getState().setBoardQuiet(widget.id, current);
  }, [data, home.ready, current, picked, widget.id]);

  const pick = (id: string) => useSignals.getState().setBoard(widget.id, id);

  const s = SIZE[c.size];
  const item = (id: string, label: ReactNode, icon: ReactNode) => (
    <Item key={id} id={id} on={current === id} c={c} onPick={pick} row={s.row} text={s.text} icon={c.showIcons ? icon : null}>
      {label}
    </Item>
  );
  // 맨 위 기본 항목: 전체 글 · 인기 글 · (로그인하면) 내가 쓴 글 · 댓글 단 글
  const allItem = specials.length > 0 && <>{specials.map((x) => item(x.id, x.label, <x.icon className={s.icon} />))}</>;
  const boardItem = (b: Board) => item(b.id, b.name, <NamedIcon name={b.icon} className={s.icon} />);

  return (
    <div
      className={cn('size-full overflow-hidden', c.surface === 'card' && 'border border-border bg-surface')}
      style={{ borderRadius: c.surface === 'card' ? c.radius : undefined }}
    >
      <div ref={measureRef} className={cn(c.surface === 'card' ? 'p-[clamp(10px,1.4cqw,16px)]' : 'py-1')}>
        {c.title.trim() && <p className="mb-2 px-2 text-[13px] font-semibold text-text-muted">{c.title}</p>}
        {!data ? (
          <div className="h-24" aria-busy />
        ) : boards.length === 0 && !c.showAll ? (
          <div className="flex flex-col items-center px-4 py-8 text-center">
            <span className="grid size-9 place-items-center rounded-xl bg-surface-2 text-text-subtle">
              <LayoutList className="size-4" />
            </span>
            <p className="mt-2.5 text-[13px] text-text-muted">보여 줄 게시판이 없어요</p>
          </div>
        ) : (
          <LayoutGroup id={groupId}>
            {c.orientation === 'horizontal' ? (
              // 가로 탭: 넘치면 옆으로 밀어서
              <div role="tablist" aria-label={c.title || '게시판'} className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
                {allItem}
                {allItem && boards.length > 0 && <span className="mx-1.5 h-4 w-px shrink-0 self-center bg-border" aria-hidden />}
                {ungrouped.map(boardItem)}
                {groups.map((g) => (
                  <div key={g.id} className="flex shrink-0 items-center gap-1">
                    {c.showGroups && <span className="mx-1.5 h-4 w-px shrink-0 bg-border" aria-hidden />}
                    {boards.filter((b) => b.groupId === g.id).map(boardItem)}
                  </div>
                ))}
              </div>
            ) : (
              <nav aria-label={c.title || '게시판'} className="flex flex-col">
                {allItem && <div className="flex flex-col gap-0.5">{allItem}</div>}
                {ungrouped.length > 0 && (
                  <div className={cn('flex flex-col gap-0.5', allItem && (c.dividers ? 'mt-2 border-t border-border pt-2' : 'mt-3'))}>
                    {ungrouped.map(boardItem)}
                  </div>
                )}
                {groups.map((g, i) => (
                  <div
                    key={g.id}
                    className={cn(
                      'flex flex-col gap-0.5',
                      (i > 0 || allItem || ungrouped.length > 0) && (c.dividers ? 'mt-2 border-t border-border pt-2' : 'mt-3'),
                    )}
                  >
                    {c.showGroups && <p className="px-3 pt-2 pb-1.5 text-[12px] font-semibold text-text-subtle">{g.name}</p>}
                    {boards.filter((b) => b.groupId === g.id).map(boardItem)}
                  </div>
                ))}
              </nav>
            )}
          </LayoutGroup>
        )}
      </div>
    </div>
  );
}

/** 항목 하나. 고른 표시는 항목 사이를 미끄러지듯 이동 (표시는 글자 아래 층) */
function Item({
  id,
  on,
  c,
  onPick,
  row,
  text,
  icon,
  children,
}: {
  id: string;
  on: boolean;
  c: BoardsConfig;
  onPick: (id: string) => void;
  row: string;
  text: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const horizontal = c.orientation === 'horizontal';
  return (
    <button
      type="button"
      role={horizontal ? 'tab' : undefined}
      aria-selected={horizontal ? on : undefined}
      aria-current={!horizontal && on ? 'page' : undefined}
      onClick={() => onPick(id)}
      className={cn(
        'relative flex shrink-0 items-center rounded-lg text-left transition-colors duration-150',
        row,
        text,
        horizontal ? 'whitespace-nowrap' : 'w-full',
        on ? (c.highlight === 'accent' ? 'font-medium text-accent' : 'font-medium text-text') : 'text-text-muted hover:bg-surface-2/60 hover:text-text',
      )}
    >
      {on && (
        <motion.span
          layoutId="pick"
          transition={spring.snappy}
          className={cn(
            'absolute z-0',
            c.highlight === 'soft' && 'inset-0 rounded-lg bg-surface-2',
            c.highlight === 'accent' && 'inset-0 rounded-lg bg-accent-soft',
            c.highlight === 'bar' && (horizontal ? 'inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-accent' : 'inset-y-1.5 left-0 w-[3px] rounded-full bg-accent'),
          )}
        />
      )}
      {icon && <span className={cn('relative z-[1] grid shrink-0 place-items-center', on ? 'text-current' : 'text-text-subtle')}>{icon}</span>}
      <span className="relative z-[1] min-w-0 truncate">{children}</span>
    </button>
  );
}
