import { useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Collapse } from '@/components/ui/Collapse';
import { toast } from '@/components/ui/Toaster';
import { useUserId } from '@/features/auth/session';
import { EMPTY_DOC } from '@/features/posts/editor/extensions';
import { PostEditor } from '@/features/posts/editor/PostEditor';
import { spring } from '@/lib/motion';
import type { StackSummary } from '../types';
import { isEmptyWelcome, saveWelcome, useWelcome } from '../welcome';

/**
 * Stack 설정 > 환영 메시지: 켜기 · 블록 에디터로 내용 쓰기.
 * 새 멤버에게 알림이 가고, 가입하고 14일 동안 Stack 첫 화면 맨 위에 카드로 보임
 */
export function WelcomeSettings({ stack, locked }: { stack: StackSummary; locked: boolean }) {
  const uid = useUserId()!;
  const qc = useQueryClient();
  const welcome = useWelcome(stack.id);
  const saved = welcome.data;
  const [enabled, setEnabled] = useState(false);
  const content = useRef<JSONContent>(EMPTY_DOC);
  const [round, setRound] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  // 서버 값으로 시작 (불러오면 · 되돌리면)
  const reset = () => {
    setEnabled(saved?.enabled ?? false);
    content.current = saved?.content ?? EMPTY_DOC;
    setDirty(false);
    setRound((n) => n + 1);
  };
  useEffect(() => {
    if (welcome.isSuccess && !dirty) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [welcome.isSuccess, saved?.updatedAt]);

  const save = async () => {
    if (busy) return;
    if (enabled && isEmptyWelcome(content.current)) return toast('보낼 내용을 써 주세요.');
    setBusy(true);
    try {
      await saveWelcome(qc, stack.id, enabled, content.current);
      setDirty(false);
      toast(enabled ? '환영 메시지를 저장했어요. 이제 새 멤버에게 보여요.' : '저장했어요. 환영 메시지는 꺼져 있어요.', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  if (welcome.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-surface" aria-busy />;

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <Checkbox
          checked={enabled}
          onChange={(v) => {
            setEnabled(v);
            setDirty(true);
          }}
        >
          새 멤버에게 환영 메시지 보내기
        </Checkbox>
        <p className="mt-1.5 pl-7 text-[13px] leading-relaxed text-text-subtle">
          가입하는 순간 알림이 가고, 가입하고 14일 동안 Stack 첫 화면 맨 위에 카드로 보여요. ‘확인했어요’ 를 누르면 다시 안 나와요.
        </p>
      </section>

      <section className={locked ? 'pointer-events-none opacity-60' : undefined}>
        <p className="mb-2 text-[13px] font-medium text-text-muted">내용</p>
        {/* 블록 에디터: 글과 같음 ('/' 로 콜아웃 · 토글 · 버튼 · 사진 등). 왼쪽 손잡이 자리만큼 안쪽 여백 */}
        <div
          data-editor-box
          className="rounded-2xl border border-border bg-bg py-4 pr-5 pl-16 transition-colors focus-within:border-border-strong pointer-coarse:pl-5 [&_.post-content]:!min-h-40 [&_.post-content]:!pb-4"
        >
          <PostEditor
            key={round}
            stackId={stack.id}
            uid={uid}
            initial={content.current}
            onChange={(d) => {
              content.current = d;
              setDirty(true);
            }}
          />
        </div>
      </section>

      <AnimatePresence initial={false}>
        {dirty && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <motion.div className="flex items-center justify-end gap-2">
              <span className="mr-auto text-[12.5px] text-text-subtle">바뀐 내용을 저장할까요?</span>
              <Button variant="ghost" disabled={busy} onClick={reset}>
                되돌리기
              </Button>
              <Button variant="primary" loading={busy} disabled={locked} onClick={() => void save()}>
                저장
              </Button>
            </motion.div>
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  );
}
