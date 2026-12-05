import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Check } from 'lucide-react';
import { StackAvatar } from '@/components/StackAvatar';
import { useUserId } from '@/features/auth/session';
import { PostContent } from '@/features/posts/PostContent';
import { spring } from '@/lib/motion';
import type { StackSummary } from './types';
import { dismissWelcome, useWelcomeCard } from './welcome';

/** Stack 첫 화면 맨 위: 새 멤버에게 운영진이 쓴 환영 메시지 ('확인했어요' 를 누르면 접히며 사라지고 다시 안 나옴) */
export function WelcomeCard({ stack }: { stack: StackSummary }) {
  const uid = useUserId();
  const qc = useQueryClient();
  const card = useWelcomeCard(stack.id);
  return (
    <AnimatePresence initial={false}>
      {card.show && card.content && uid && (
        <motion.section
          key="welcome"
          aria-label="환영 메시지"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={spring.smooth}
          className="overflow-hidden"
        >
          {/* 위 여백도 접히는 높이 안에 (다 접힌 뒤 여백이 한 번에 사라지며 아래가 튀지 않게) */}
          <div className="pt-4 lg:pt-6">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="flex items-center gap-3">
                <span className="size-10 shrink-0 overflow-hidden rounded-xl text-[16px]">
                  <StackAvatar name={stack.name} icon={stack.icon} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-semibold tracking-tight">{stack.name}에 오신 걸 환영해요</p>
                  <p className="text-[12.5px] text-text-subtle">운영진이 새 멤버에게 남긴 안내예요</p>
                </div>
              </div>
              <div className="mt-4">
                <PostContent doc={card.content} />
              </div>
              <div className="mt-4 flex justify-end">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={spring.snappy}
                  onClick={() => void dismissWelcome(qc, uid, stack.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-[13.5px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"
                >
                  <Check className="size-4" strokeWidth={2.5} />
                  확인했어요
                </motion.button>
              </div>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
