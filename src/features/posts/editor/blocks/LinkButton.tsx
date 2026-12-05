import { mergeAttributes, Node } from '@tiptap/core';
import { Link } from 'react-router';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { isSafeHref } from '../safe';
import { cn } from '@/lib/cn';

type Look = 'accent' | 'outline';
type Align = 'left' | 'center' | 'right';
const LOOK: Record<Look, string> = {
  accent: 'bg-accent text-on-accent hover:bg-accent-hover',
  outline: 'border border-border-strong text-text hover:bg-surface-2',
};

/** 버튼: 누르면 주소가 열림 (가입 안내 · 이벤트 · 외부 링크) */
export const LinkButton = Node.create({
  name: 'linkButton',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      label: { default: '바로 가기', parseHTML: (el) => el.getAttribute('data-label') ?? '', renderHTML: (a) => ({ 'data-label': a.label }) },
      href: { default: '', parseHTML: (el) => el.getAttribute('data-href') ?? '', renderHTML: (a) => ({ 'data-href': a.href }) },
      look: { default: 'accent', parseHTML: (el) => el.getAttribute('data-look') ?? 'accent', renderHTML: (a) => ({ 'data-look': a.look }) },
      align: { default: 'left', parseHTML: (el) => el.getAttribute('data-align') ?? 'left', renderHTML: (a) => ({ 'data-align': a.align }) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-link-button]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-link-button': '' })],
  addNodeView: () => ReactNodeViewRenderer(LinkButtonView),
});

function LinkButtonView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const editing = editor.isEditable;
  const [open, setOpen] = useState(false);
  const label = String(node.attrs.label || '바로 가기');
  const href = String(node.attrs.href ?? '');
  const look = (node.attrs.look ?? 'accent') as Look;
  const align = (node.attrs.align ?? 'left') as Align;
  const cls = cn(
    'inline-flex h-10 max-w-full items-center gap-2 rounded-xl px-5 text-[14px] font-semibold no-underline transition-colors',
    LOOK[look],
    selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
  );

  return (
    <NodeViewWrapper
      className={cn('my-3 flex', align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start')}
      contentEditable={false}
    >
      {editing ? (
        <button type="button" className={cls} onClick={() => setOpen(true)}>
          <span className="truncate">{label}</span>
          {!href && <span className="text-[11px] font-normal opacity-70">· 주소 없음</span>}
        </button>
      ) : href && isSafeHref(href) ? (
        inApp(href) ? (
          // 같은 사이트 안 주소: 새 탭 없이 바로 그 화면으로
          <Link to={inApp(href)!} className={cls}>
            <span className="truncate">{label}</span>
          </Link>
        ) : (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={cls}>
            <span className="truncate">{label}</span>
            <ExternalLink className="size-3.5 shrink-0 opacity-70" />
          </a>
        )
      ) : null}
      {editing && <ButtonDialog open={open} onClose={() => setOpen(false)} attrs={{ label, href, look, align }} onSave={updateAttributes} />}
    </NodeViewWrapper>
  );
}

function ButtonDialog({
  open,
  onClose,
  attrs,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  attrs: { label: string; href: string; look: Look; align: Align };
  onSave: (a: Partial<typeof attrs>) => void;
}) {
  const [draft, setDraft] = useState(attrs);
  // 열 때마다 지금 값에서 시작
  useEffect(() => {
    if (open) setDraft(attrs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const fixed = (v: string) => {
    const t = v.trim();
    return t && !/^[a-z][a-z0-9+.-]*:/i.test(t) ? `https://${t}` : t;
  };
  const bad = !!draft.href.trim() && !isSafeHref(fixed(draft.href));
  return (
    <Dialog open={open} onClose={onClose} title="버튼">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (bad) return;
          onSave({ ...draft, label: draft.label.trim().slice(0, 40) || '바로 가기', href: fixed(draft.href) });
          onClose();
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">
          버튼 글자
          <input
            data-autofocus
            value={draft.label}
            maxLength={40}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            className="h-10 rounded-lg border border-border bg-bg px-3 text-[14px] text-text outline-none focus:border-accent"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">
          누르면 열릴 주소
          <input
            value={draft.href}
            placeholder="https://"
            onChange={(e) => setDraft({ ...draft, href: e.target.value })}
            className={cn('h-10 rounded-lg border bg-bg px-3 text-[14px] text-text outline-none focus:border-accent', bad ? 'border-danger' : 'border-border')}
          />
          {bad && <span className="text-[12px] text-danger">http:// 또는 https:// 주소만 넣을 수 있어요.</span>}
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label="버튼 모양"
            value={draft.look}
            onChange={(v) => setDraft({ ...draft, look: v })}
            segments={[
              { value: 'accent', label: '강조' },
              { value: 'outline', label: '테두리' },
            ]}
          />
          <SegmentedControl
            label="버튼 위치"
            value={draft.align}
            onChange={(v) => setDraft({ ...draft, align: v })}
            segments={[
              { value: 'left', label: '왼쪽' },
              { value: 'center', label: '가운데' },
              { value: 'right', label: '오른쪽' },
            ]}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button variant="primary" type="submit" disabled={bad}>
            적용
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** 이 사이트 안 주소면 앱 안 경로 (아니면 null) */
function inApp(href: string) {
  try {
    const u = new URL(href);
    const base = new URL(import.meta.env.BASE_URL, window.location.origin);
    if (u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) return null;
    return '/' + u.pathname.slice(base.pathname.length) + u.search + u.hash;
  } catch {
    return null;
  }
}
