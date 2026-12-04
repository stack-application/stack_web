import type { ReactNode } from 'react';

/** 아직 만들지 않은 화면 — 어떤 단계에서 채워지는지 안내 */
export function Placeholder({
  title,
  description,
  note,
  header,
}: {
  title: string;
  description?: string;
  note: string;
  header?: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      {header}
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1.5 text-[15px] text-text-muted">{description}</p>}
      <div className="mt-8 rounded-2xl border border-dashed border-border-strong px-6 py-14 text-center text-sm text-text-subtle">
        {note}
      </div>
    </div>
  );
}
