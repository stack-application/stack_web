import type { ThemeColors } from '@/theme/tokens';
import { cn } from '@/lib/cn';

/** 테마 색으로 그린 작은 화면 (사이드바 · 글자 · 카드 · 버튼 · 상태 색) */
export function ThemePreview({ colors, className }: { colors: ThemeColors; className?: string }) {
  const c = colors;
  return (
    <div aria-hidden className={cn('relative overflow-hidden', className)} style={{ background: c.bg }}>
      <div className="absolute inset-y-0 left-0 flex w-[30%] flex-col gap-[5px] p-2" style={{ background: c.sidebar, borderRight: `1px solid ${c.border}` }}>
        <span className="h-[5px] w-3/4 rounded-full" style={{ background: c.text }} />
        <span className="mt-0.5 h-[9px] rounded-[3px]" style={{ background: c['surface-2'] }} />
        <span className="h-[4px] w-2/3 rounded-full" style={{ background: c['text-subtle'] }} />
        <span className="h-[4px] w-1/2 rounded-full" style={{ background: c['text-subtle'] }} />
      </div>
      <div className="absolute inset-y-0 right-0 left-[30%] flex flex-col gap-[5px] p-2.5">
        <span className="h-[6px] w-2/5 rounded-full" style={{ background: c.text }} />
        <span className="h-[4px] w-3/5 rounded-full" style={{ background: c['text-muted'] }} />
        <div className="mt-auto flex items-center gap-1.5 rounded-[5px] p-1.5" style={{ background: c.surface, border: `1px solid ${c.border}` }}>
          <span className="h-[9px] w-7 rounded-[3px]" style={{ background: c.accent }} />
          <span className="ml-auto size-[6px] rounded-full" style={{ background: c.success }} />
          <span className="size-[6px] rounded-full" style={{ background: c.warning }} />
          <span className="size-[6px] rounded-full" style={{ background: c.danger }} />
        </div>
      </div>
    </div>
  );
}

/** 시스템 설정: 왼쪽 위는 라이트, 오른쪽 아래는 다크 */
export function SystemPreview({ light, dark, className }: { light: ThemeColors; dark: ThemeColors; className?: string }) {
  return (
    <div aria-hidden className={cn('relative overflow-hidden', className)}>
      <div className="absolute inset-0">
        <ThemePreview colors={light} className="size-full" />
      </div>
      <div className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
        <ThemePreview colors={dark} className="size-full" />
      </div>
    </div>
  );
}
