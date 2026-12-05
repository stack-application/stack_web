import { Icon, type IconNode, type LucideProps } from 'lucide-react';
import { useEffect, useReducer } from 'react';
import { cn } from '@/lib/cn';

/**
 * 이름으로 아이콘 그리기 (예: 'house', 'gamepad-2') 또는 이모지 (예: '🍰').
 * 아이콘은 쓰는 것의 모양 파일만 받아서 그리고 (scripts/gen-icon-list.mjs 가 public/icons/lucide 에 만들어 둠),
 * 한 번 받은 것은 기억해 바로 그린다. 모르는 이름이면 fallback 아이콘.
 */
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** 아이콘 이름이 아니면 이모지 (DB 규칙과 같음: 16자 이하 · ASCII 가 아닌 글자 포함) */
export const isEmojiIcon = (v: string) => !NAME_RE.test(v) && v.length > 0 && v.length <= 32 && /[^\x01-\x7f]/.test(v) && !/[\s<>"'&\\/]/.test(v);
const cache = new Map<string, IconNode | null>();
const pending = new Map<string, Promise<IconNode | null>>();

/** 이 이름의 아이콘 모양 받기 (없는 이름이면 null) */
export function loadIcon(name: string): Promise<IconNode | null> {
  if (cache.has(name)) return Promise.resolve(cache.get(name)!);
  if (!NAME_RE.test(name) || name.length > 64) return Promise.resolve(null);
  let p = pending.get(name);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}icons/lucide/${name}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<[string, Record<string, string>][]>) : null))
      .then((node) => {
        const icon = node ? (node.map(([tag, attrs], i) => [tag, { ...attrs, key: String(i) }]) as IconNode) : null;
        cache.set(name, icon);
        return icon;
      })
      .catch(() => {
        pending.delete(name); // 네트워크 문제면 다음에 다시
        return null;
      });
    pending.set(name, p);
  }
  return p;
}

export function NamedIcon({ name, fallback = 'list', className, ...props }: LucideProps & { name: string; fallback?: string }) {
  const emoji = isEmojiIcon(name);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (emoji) return;
    if (cache.has(name) && (cache.get(name) || cache.has(fallback))) return;
    let alive = true;
    void loadIcon(name).then(async (icon) => {
      if (!icon && fallback !== name) await loadIcon(fallback);
      if (alive) rerender();
    });
    return () => {
      alive = false;
    };
  }, [name, fallback, emoji]);
  // 이모지: 아이콘과 같은 자리 크기에 꽉 차게 (자리 높이 기준 글자 크기)
  if (emoji)
    return (
      <span aria-hidden className={cn('inline-grid shrink-0 place-items-center [container-type:size]', className)}>
        <span className="leading-none" style={{ fontSize: '92cqh', fontFamily: 'emoji, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' }}>
          {name}
        </span>
      </span>
    );
  const node = cache.get(name) ?? cache.get(fallback);
  // 받는 동안 같은 크기 자리 (글자 · 줄이 흔들리지 않게)
  if (!node) return <span aria-hidden className={cn('inline-block shrink-0', className)} />;
  return <Icon iconNode={node} className={className} {...props} />;
}
