import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { spring } from '@/lib/motion';
import { SIDEBAR, usePeek, useSidebar } from '@/stores/ui';
import { ResizeHandle } from './sidebar/ResizeHandle';
import { Sidebar } from './sidebar/Sidebar';
import { SlimSidebar } from './sidebar/SlimSidebar';
import { StackIconShare } from './sidebar/stackIconShare';

/**
 * 고정 사이드바 (데스크톱 · 태블릿).
 * - 기본 / 얇은(아이콘) 모드. 태블릿은 항상 얇게(forceSlim)
 * - hidden(Stack 안) 또는 접힘이면 너비 0 으로 미끄러지듯 사라진다
 *
 * 너비는 MotionValue: 바깥 너비 = 현재 너비 × 펼침 정도(0~1).
 * 드래그 중에는 React 렌더 없이 같은 프레임에 바깥/안쪽이 함께 바뀌므로 어긋나지 않는다.
 */
export function DockedSidebar({ hidden, forceSlim = false }: { hidden: boolean; forceSlim?: boolean }) {
  const collapsed = useSidebar((s) => s.collapsed) && !forceSlim;
  const storedWidth = useSidebar((s) => s.width);
  const storedSlim = useSidebar((s) => s.slim);
  const [drag, setDrag] = useState<{ slim: boolean } | null>(null);

  const slim = drag ? drag.slim : forceSlim || storedSlim;
  const closed = hidden || collapsed;

  // Stack 으로 들어갈 때 아이콘이 헤더로 날아가는 동안만 layoutId 공유, 끝나면 끊음 (나올 때는 바로 다시 공유)
  const [shareAfterHide, setShareAfterHide] = useState(false);
  useEffect(() => {
    if (!hidden) return setShareAfterHide(true);
    const t = window.setTimeout(() => setShareAfterHide(false), 1500);
    return () => window.clearTimeout(t);
  }, [hidden]);
  const shareIcons = !hidden || shareAfterHide;

  const width = useMotionValue(slim ? SIDEBAR.slim : storedWidth); // 현재 보이는 너비
  const fullWidth = useMotionValue(storedWidth); // 기본 사이드바 내용의 너비 (드래그 중에만 실시간 변경)
  const openness = useMotionValue(closed ? 0 : 1);
  const outerWidth = useTransform(() => width.get() * openness.get());
  const innerOpacity = useTransform(openness, [0, 0.5, 1], [0, 0.55, 1]);

  // 저장된 너비 반영 (드래그 중이 아닐 때)
  useEffect(() => {
    if (!drag) fullWidth.set(storedWidth);
  }, [storedWidth, drag, fullWidth]);

  // 모드 전환(기본 ↔ 얇게): 너비를 스프링으로. 드래그 중 기본 모드에서는 핸들이 직접 제어
  const slimRef = useRef(slim);
  useEffect(() => {
    const modeChanged = slimRef.current !== slim;
    slimRef.current = slim;
    if (drag && !modeChanged) return;
    const c = animate(width, slim ? SIDEBAR.slim : drag ? fullWidth.get() : storedWidth, spring.smooth);
    return () => c.stop();
  }, [slim, storedWidth, drag, width, fullWidth]);

  useEffect(() => {
    const c = animate(openness, closed ? 0 : 1, spring.smooth);
    return () => c.stop();
  }, [closed, openness]);

  return (
    <motion.div className="relative h-full shrink-0" style={{ width: outerWidth }}>
      {/* 접힐 때: 오른쪽에 붙은 채 밀려 나감 */}
      <motion.div
        className="absolute inset-y-0 right-0 overflow-hidden border-r border-border bg-sidebar"
        style={{ width, opacity: innerOpacity }}
        inert={closed}
        aria-hidden={closed || undefined}
      >
        {/*
          기본/얇은 내용은 각자 고정 너비로 왼쪽에 붙여 겹쳐 두고 교차 페이드.
          줄어드는 동안 내용이 찌그러지지 않고, Stack 아이콘·선택 배경은 layoutId 로 새 위치까지 이어서 움직인다.
        */}
        <StackIconShare.Provider value={shareIcons}>
          <AnimatePresence initial={false}>
            {slim ? (
              <motion.div
                key="slim"
                className="absolute inset-y-0 left-0"
                style={{ width: SIDEBAR.slim }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.22, delay: 0.06 } }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
              >
                <SlimSidebar canExpand={!forceSlim} />
              </motion.div>
            ) : (
              <motion.div
                key="full"
                className="absolute inset-y-0 left-0"
                style={{ width: fullWidth }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.22, delay: 0.06 } }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
              >
                <Sidebar mode="docked" />
              </motion.div>
            )}
          </AnimatePresence>
        </StackIconShare.Provider>
      </motion.div>
      {!closed && !forceSlim && (
        <ResizeHandle
          slim={slim}
          getWidth={() => width.get()}
          setLive={(w) => {
            // 얇은 모드로 붙는 중에는 스프링에 맡김
            if (w === SIDEBAR.slim) return;
            width.set(w);
            fullWidth.set(w);
          }}
          onPreview={setDrag}
          onCommit={(w, toSlim) => {
            const st = useSidebar.getState();
            st.setSlim(toSlim);
            if (!toSlim) st.setWidth(w);
          }}
        />
      )}
    </motion.div>
  );
}

/** 데스크톱에서 접혀 있을 때: 왼쪽 가장자리(또는 펼치기 버튼)에 마우스를 대면 떠오르는 사이드바 */
export function PeekSidebar() {
  const open = usePeek((s) => s.open);
  const { show, hideSoon, hide } = usePeek.getState();
  const width = useSidebar((s) => s.width);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, hide]);

  // 접힌 상태가 끝나면(언마운트) 닫아 둔다
  useEffect(() => () => usePeek.getState().hide(), []);

  return (
    <>
      <div aria-hidden className="fixed inset-y-0 left-0 z-40 w-3" onPointerEnter={(e) => e.pointerType === 'mouse' && show()} onPointerLeave={hideSoon} />
      <AnimatePresence>
        {open && (
          // 상단 바 아래에서 시작 → 펼치기 버튼을 가리지 않음
          <motion.div
            className="fixed top-14 bottom-2 left-2 z-50 overflow-hidden rounded-2xl border border-border-strong shadow-[0_16px_48px_rgb(0_0_0/0.28)]"
            style={{ width }}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16, transition: { duration: 0.16 } }}
            transition={spring.smooth}
            onPointerEnter={show}
            onPointerLeave={hideSoon}
          >
            <Sidebar mode="peek" />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/**
 * 태블릿: 얇은 사이드바 옆에 떠오르는 전체 사이드바.
 * 얇은 사이드바의 "전체 메뉴" 버튼으로 열고, 바깥을 누르거나 Esc · 페이지 이동 시 닫힌다.
 * 마우스가 있으면 버튼/패널에서 벗어날 때도 닫힌다.
 */
export function FlyoutSidebar() {
  const open = usePeek((s) => s.open);
  const { show, hideSoon, hide } = usePeek.getState();
  const width = useSidebar((s) => s.width);
  const { pathname } = useLocation();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => hide(), [pathname, hide]);
  useEffect(() => () => usePeek.getState().hide(), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (panelRef.current?.contains(t) || t.closest('[data-flyout-trigger], [role="menu"]')) return;
      hide();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, hide]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          className="fixed top-2 bottom-2 z-50 overflow-hidden rounded-2xl border border-border-strong shadow-[0_16px_48px_rgb(0_0_0/0.28)]"
          style={{ left: SIDEBAR.slim + 8, width }}
          initial={{ opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -14, transition: { duration: 0.16 } }}
          transition={spring.smooth}
          onPointerEnter={show}
          onPointerLeave={(e) => e.pointerType === 'mouse' && hideSoon()}
        >
          <Sidebar mode="flyout" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
