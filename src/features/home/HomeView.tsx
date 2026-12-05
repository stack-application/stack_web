import { useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { motion } from 'motion/react';
import { House, Paintbrush, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { EMPTY_DOC, summarize } from '@/features/posts/editor/extensions';
import { PostEditor } from '@/features/posts/editor/PostEditor';
import { PostContent } from '@/features/posts/PostContent';
import { useCan } from '@/features/stacks/members/api';
import type { StackSummary } from '@/features/stacks/types';
import { useHotkey } from '@/hooks/useHotkey';
import { spring } from '@/lib/motion';
import { homeKey, saveStackHome, useStackHome } from './api';
import { HOME_EXTENSIONS, HOME_SLASH_ITEMS } from './blocks';
import { BlockContext } from '@/features/posts/editor/blocks/context';

/** 홈에 보일 게 있는지 (빈 줄만 있으면 없음) */
const hasContent = (doc: JSONContent) => {
  const blocks = doc.content ?? [];
  return blocks.some((b) => b.type !== 'paragraph' || (b.content?.length ?? 0) > 0) || !!summarize(doc).excerpt;
};

/**
 * Stack 홈: 운영진이 블록으로 꾸민 첫 화면.
 * 홈 꾸미기 권한이 있으면 그 자리에서 바로 편집 (글 · 사진 · 배너 · 새 글 · 버튼), 저장하면 모두에게.
 */
export function HomeView({ stack }: { stack: StackSummary }) {
  const home = useStackHome(stack.id);
  const can = useCan(stack.id);
  const uid = useUserId();
  const [editing, setEditing] = useState(false);
  const ctx = { stackId: stack.id, slug: stack.slug, uid };

  if (home.isPending) return null;
  return (
    <BlockContext.Provider value={ctx}>
      <Swap id={editing ? 'edit' : home.data ? 'view' : 'empty'} className="flex flex-1 flex-col" fill>
        {editing ? (
          <HomeEditor stack={stack} uid={uid!} initial={home.data?.content ?? EMPTY_DOC} exists={!!home.data} onDone={() => setEditing(false)} />
        ) : home.data ? (
          <div className="flex flex-col">
            {can('manage_home') && (
              <div className="flex justify-end pb-2">
                <Button variant="ghost" icon={<Paintbrush className="size-4" />} onClick={() => setEditing(true)} className="h-8 px-2.5 text-[13px]">
                  홈 꾸미기
                </Button>
              </div>
            )}
            <PostContent doc={home.data.content} extensions={HOME_EXTENSIONS} />
          </div>
        ) : (
          <motion.div
            className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring.smooth}
          >
            <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-text-subtle">
              <House className="size-5" />
            </span>
            <p className="mt-3 text-[15px] font-medium">아직 홈이 없어요</p>
            <p className="mt-1 max-w-sm text-[13px] text-text-subtle">
              홈을 꾸미면 Stack 에 들어온 사람이 가장 먼저 봐요. 배너 · 새 글 · 버튼 · 사진을 자유롭게 놓을 수 있어요.
            </p>
            {can('manage_home') && (
              <Button variant="primary" icon={<Paintbrush className="size-4" />} onClick={() => setEditing(true)} className="mt-5">
                홈 꾸미기
              </Button>
            )}
          </motion.div>
        )}
      </Swap>
    </BlockContext.Provider>
  );
}

function HomeEditor({ stack, uid, initial, exists, onDone }: { stack: StackSummary; uid: string; initial: JSONContent; exists: boolean; onDone: () => void }) {
  const qc = useQueryClient();
  const doc = useRef<JSONContent>(initial);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  const save = async (content: JSONContent | null) => {
    setSaving(true);
    try {
      await saveStackHome(stack.id, content);
      await qc.invalidateQueries({ queryKey: homeKey(stack.id) });
      toast(content ? '홈을 저장했어요.' : '홈을 없앴어요. 첫 화면은 글 목록이에요.', 'success');
      onDone();
    } catch (e) {
      toast((e as Error).message, 'danger');
      setSaving(false);
    }
  };
  // 비어 있으면 홈을 없앰
  const submit = () => void save(hasContent(doc.current) ? doc.current : null);
  useHotkey('KeyS', submit);

  return (
    <div className="flex flex-col">
      {/* 꾸미는 중: 위에 붙어 있는 막대 */}
      <div className="sticky top-0 z-20 -mx-2 mb-4 flex items-center gap-2 bg-bg/85 px-2 py-2.5 backdrop-blur-md">
        <span className="inline-flex items-center gap-2 text-[13px] font-medium text-text-muted">
          <Paintbrush className="size-4 text-accent" />홈 꾸미는 중
        </span>
        <span className="hidden text-[12px] text-text-subtle sm:inline">'/' 로 배너 · 새 글 · 버튼을 넣어요</span>
        <div className="ml-auto flex items-center gap-1.5">
          {exists && (
            <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setRemoving(true)} className="h-8 px-2.5 text-[13px] hover:text-danger">
              <span className="hidden sm:inline">홈 없애기</span>
            </Button>
          )}
          <Button variant="ghost" onClick={() => (dirty ? setLeaving(true) : onDone())} className="h-8 px-3 text-[13px]">
            취소
          </Button>
          <Button variant="primary" loading={saving} onClick={submit} className="h-8 px-3.5 text-[13px]">
            저장
          </Button>
        </div>
      </div>

      <div className="pl-0 sm:pl-2">
        <PostEditor
          stackId={stack.id}
          uid={uid}
          initial={initial}
          extensions={HOME_EXTENSIONS}
          slashItems={HOME_SLASH_ITEMS}
          onChange={(d) => {
            doc.current = d;
            setDirty(true);
          }}
        />
      </div>

      <Dialog open={leaving} onClose={() => setLeaving(false)} title="저장하지 않고 나갈까요?" description="고친 내용은 사라져요.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setLeaving(false)}>
            계속 꾸미기
          </Button>
          <Button variant="danger" onClick={onDone} data-autofocus>
            나가기
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={removing}
        onClose={() => !saving && setRemoving(false)}
        title="홈을 없앨까요?"
        description="첫 화면이 다시 글 목록이 돼요. 꾸민 내용은 되돌릴 수 없어요."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemoving(false)} disabled={saving}>
            취소
          </Button>
          <Button variant="danger" loading={saving} onClick={() => void save(null)} data-autofocus>
            없애기
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
