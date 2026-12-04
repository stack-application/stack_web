import { MARK, WORD, WORDMARK } from './brand/logoPaths';

/** Stack 아이콘 (세 층). 색은 currentColor */
export function StackLogo({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${MARK.width} ${MARK.height}`} fill="currentColor" aria-hidden className={className}>
      {MARK.layers.map((d) => (
        <path key={d.slice(0, 24)} d={d} />
      ))}
    </svg>
  );
}

/** 가로형 로고 (아이콘 + Stack). 높이를 정하면 너비는 비율대로 */
export function StackWordmark({ className, label = 'Stack' }: { className?: string; label?: string }) {
  return (
    <svg viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`} fill="currentColor" role="img" aria-label={label} className={className}>
      {MARK.layers.map((d) => (
        <path key={d.slice(0, 24)} d={d} />
      ))}
      <g transform={`translate(${WORDMARK.textX} ${WORDMARK.textY})`}>
        {WORD.paths.map((d) => (
          <path key={d.slice(0, 24)} d={d} />
        ))}
      </g>
    </svg>
  );
}

/** 가로형 로고의 가로 ÷ 세로 */
export const WORDMARK_RATIO = WORDMARK.width / WORDMARK.height;
/** 아이콘의 가로 ÷ 세로 */
export const MARK_RATIO = MARK.width / MARK.height;
