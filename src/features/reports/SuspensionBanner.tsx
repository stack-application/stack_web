import { Ban } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { Collapse } from '@/components/ui/Collapse';
import { spring } from '@/lib/motion';
import { useMySuspension } from './api';

/** 이용 제한 중이면 화면 맨 위에 안내 (읽기는 되고 쓰기만 막힘) */
export function SuspensionBanner() {
  const s = useMySuspension().data;
  return (
    <AnimatePresence initial={false}>
      {s && (
        <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
          <div className="flex items-start gap-2.5 border-b border-danger/30 bg-danger/10 px-5 py-3 text-[13px] lg:px-10">
            <Ban className="mt-0.5 size-4 shrink-0 text-danger" />
            <p className="min-w-0 text-text-muted">
              <span className="font-medium text-text">
                {new Date(s.until).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} 까지 이용이 제한된 계정이에요.
              </span>{' '}
              글 · 댓글 쓰기, 좋아요, 가입 등을 할 수 없어요.
              {s.reason && ` 사유: ${s.reason}`} 문의는 설정의 "문의 · 신고"를 이용해 주세요.
            </p>
          </div>
        </Collapse>
      )}
    </AnimatePresence>
  );
}
