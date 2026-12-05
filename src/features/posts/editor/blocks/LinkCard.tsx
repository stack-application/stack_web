import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ArrowUpRight, Globe, Link2, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { cn } from '@/lib/cn';
import { isSafeHref, withScheme } from '../safe';

/** 링크: 주소를 상자로 (제목 · 사이트 주소). 누르면 새 창 */
export const LinkCard = Node.create({
  name: 'linkCard',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      href: { default: '', parseHTML: (el) => el.getAttribute('data-href') ?? '', renderHTML: (a) => ({ 'data-href': a.href }) },
      title: { default: '', parseHTML: (el) => el.getAttribute('data-title') ?? '', renderHTML: (a) => ({ 'data-title': a.title }) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-link-card]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-link-card': '' })],
  addNodeView: () => ReactNodeViewRenderer(LinkCardView),
});

/** 보여 줄 사이트 이름 (example.com) */
const siteOf = (href: string) => {
  if (href.startsWith('mailto:')) return href.slice(7);
  try {
    return new URL(href).host.replace(/^www\./, '');
  } catch {
    return href;
  }
};

function LinkCardView({ node, editor, updateAttributes, selected, deleteNode }: NodeViewProps) {
  const editing = editor.isEditable;
  const href = String(node.attrs.href ?? '');
  const title = String(node.attrs.title ?? '');
  const ok = !!href && isSafeHref(href);
  // 넣자마자(주소 없음) 바로 주소 묻기
  const [open, setOpen] = useState(editing && !href);
  const Icon = href.startsWith('mailto:') ? Mail : Globe;

  const card = (
    <span
      className={cn(
        'flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 text-left transition-colors hover:border-border-strong hover:bg-surface-2/60',
        selected && editing && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bg text-text-muted">
        {ok ? <Icon className="size-4" /> : <Link2 className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium text-text">{ok ? title || siteOf(href) : '링크 주소를 넣어 주세요'}</span>
        {ok && <span className="block truncate text-[12px] text-text-subtle">{href}</span>}
      </span>
      {ok && <ArrowUpRight className="size-4 shrink-0 text-text-subtle" />}
    </span>
  );

  if (!editing && !ok) return <NodeViewWrapper />;
  return (
    <NodeViewWrapper className="my-2" contentEditable={false}>
      {editing ? (
        <button type="button" className="block w-full" onClick={() => setOpen(true)}>
          {card}
        </button>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="block no-underline">
          {card}
        </a>
      )}
      {editing && (
        <LinkDialog
          open={open}
          onClose={() => setOpen(false)}
          href={href}
          title={title}
          onSave={(a) => updateAttributes(a)}
          onEmpty={() => !href && deleteNode()}
        />
      )}
    </NodeViewWrapper>
  );
}

function LinkDialog({
  open,
  onClose,
  href,
  title,
  onSave,
  onEmpty,
}: {
  open: boolean;
  onClose: () => void;
  href: string;
  title: string;
  onSave: (a: { href: string; title: string }) => void;
  /** 주소 없이 닫으면 (막 넣은 빈 링크는 지움) */
  onEmpty: () => void;
}) {
  const [draft, setDraft] = useState({ href, title });
  useEffect(() => {
    if (open) setDraft({ href, title });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const url = withScheme(draft.href);
  const bad = !!url && !isSafeHref(url);
  const close = () => {
    onClose();
    onEmpty();
  };
  return (
    <Dialog open={open} onClose={close} title="링크">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!url || bad) return;
          onSave({ href: url, title: draft.title.trim().slice(0, 120) });
          onClose();
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">
          주소
          <input
            data-autofocus
            value={draft.href}
            placeholder="https://"
            onChange={(e) => setDraft({ ...draft, href: e.target.value })}
            className={cn('h-10 rounded-lg border bg-bg px-3 text-[14px] text-text outline-none focus:border-accent', bad ? 'border-danger' : 'border-border')}
          />
          {bad && <span className="text-[12px] text-danger">http:// 또는 https:// 주소만 넣을 수 있어요.</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">
          보여 줄 이름 <span className="text-[12px] text-text-subtle">비우면 사이트 주소가 보여요</span>
          <input
            value={draft.title}
            maxLength={120}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            className="h-10 rounded-lg border border-border bg-bg px-3 text-[14px] text-text outline-none focus:border-accent"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          <Button variant="primary" type="submit" disabled={!url || bad}>
            적용
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
