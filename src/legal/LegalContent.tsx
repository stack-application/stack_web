import type { LegalDocument } from './documents';

/** 약관 본문 렌더링 (페이지와 동의 화면의 대화상자에서 공용) */
export function LegalContent({ doc }: { doc: LegalDocument }) {
  return (
    <div className="flex flex-col gap-6 text-[14px] leading-relaxed text-text-muted">
      <p className="text-xs text-text-subtle">시행일 {doc.effective}</p>
      {doc.sections.map((s) => (
        <section key={s.title}>
          <h3 className="mb-1.5 text-[15px] font-semibold text-text">{s.title}</h3>
          {s.body.map((b, i) =>
            Array.isArray(b) ? (
              <ul key={i} className="mt-1.5 flex list-disc flex-col gap-1 pl-5 marker:text-text-subtle">
                {b.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            ) : (
              <p key={i} className="mt-1.5 first:mt-0">
                {b}
              </p>
            ),
          )}
        </section>
      ))}
    </div>
  );
}
