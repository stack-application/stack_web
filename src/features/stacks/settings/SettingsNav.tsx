import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { sectionPath, type SectionId, type SettingsSection } from './sections';

/**
 * Stack 설정 메뉴 (화면 안). 태블릿 · 데스크톱은 사이드바에 있으므로 여기서는
 * 휴대폰 위쪽 가로 탭만 (스크롤해도 붙어 있음, 고른 탭이 보이게 자동 스크롤)
 */
export function SettingsNav({ slug, sections, current }: { slug: string; sections: SettingsSection[]; current: SectionId }) {
  return <PhoneTabs slug={slug} sections={sections} current={current} />;
}

function PhoneTabs({ slug, sections, current }: { slug: string; sections: SettingsSection[]; current: SectionId }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [current]);

  return (
    <nav
      ref={ref}
      aria-label="Stack 설정 메뉴"
      className="no-scrollbar sticky top-0 z-10 flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-bg/90 px-4 py-2 backdrop-blur md:hidden"
    >
      {sections.map((s) => (
        <Link
          key={s.id}
          to={sectionPath(slug, s.id)}
          replace
          aria-current={s.id === current ? 'page' : undefined}
          className={cn(
            'relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors duration-150',
            s.id === current ? (s.danger ? 'font-medium text-danger' : 'font-medium text-text') : s.danger ? 'text-danger/80' : 'text-text-muted',
          )}
        >
          {s.id === current && (
            <motion.span layoutId="stack-settings-tab" className="absolute inset-0 z-0 rounded-full bg-surface-2" transition={spring.snappy} />
          )}
          <s.icon className="relative z-[1] size-3.5" />
          <span className="relative z-[1]">{s.label}</span>
        </Link>
      ))}
    </nav>
  );
}
