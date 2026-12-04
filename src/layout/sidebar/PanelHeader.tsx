import { ChevronsLeft, PanelLeftDashed, X } from 'lucide-react';
import { Link } from 'react-router';
import { IconButton } from '@/components/ui/IconButton';
import { Tooltip } from '@/components/ui/Tooltip';
import { StackWordmark } from '@/components/StackLogo';
import { modLabel } from '@/hooks/useHotkey';
import { useDrawer, usePeek, useSidebar } from '@/stores/ui';
import { useSidebarMode } from './context';

/** 사이드바 맨 위: 로고 + 모드별 접기/고정/닫기 버튼 */
export function PanelHeader() {
  const mode = useSidebarMode();
  const setCollapsed = useSidebar((s) => s.setCollapsed);
  const setSlim = useSidebar((s) => s.setSlim);
  const closeDrawer = useDrawer((s) => s.setOpen);
  const hidePeek = usePeek((s) => s.hide);

  return (
    <div className="group/header flex h-12 shrink-0 items-center gap-1 px-3">
      {/* 로고 왼쪽 여백 16px (헤더 12 + 4), 높이 18px — 헤더 안에서 여유 있게 */}
      <Link to="/" aria-label="Stack 홈" className="flex min-w-0 flex-1 items-center rounded-md py-1.5 pl-1 text-text outline-offset-2">
        <StackWordmark className="h-[18px] w-auto" />
      </Link>
 {mode === 'docked' && (
        <Tooltip label="얇게 보기" side="bottom">
          <IconButton
            aria-label="사이드바 얇게 보기"
            onClick={() => setSlim(true)}
            className="opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100"
          >
            <PanelLeftDashed className="size-4" />
          </IconButton>
        </Tooltip>
      )}
      {mode === 'docked' && (
        <Tooltip label="사이드바 접기" shortcut={`${modLabel} \\`} side="bottom">
          <IconButton
            aria-label="사이드바 접기"
            onClick={() => setCollapsed(true)}
            className="opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100"
          >
            <ChevronsLeft className="size-4" />
          </IconButton>
        </Tooltip>
      )}
      {mode === 'peek' && (
        <Tooltip label="사이드바 고정" shortcut={`${modLabel} \\`} side="bottom">
          <IconButton
            aria-label="사이드바 고정"
            onClick={() => {
              hidePeek();
              setCollapsed(false);
            }}
          >
            <ChevronsLeft className="size-4 rotate-180" />
          </IconButton>
        </Tooltip>
      )}
      {mode === 'flyout' && (
        <IconButton aria-label="전체 메뉴 닫기" onClick={hidePeek}>
          <X className="size-4" />
        </IconButton>
      )}
      {mode === 'drawer' && (
        <IconButton aria-label="사이드바 닫기" onClick={() => closeDrawer(false)}>
          <X className="size-4" />
        </IconButton>
      )}
    </div>
  );
}
