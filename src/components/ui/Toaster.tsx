import { AnimatePresence, motion } from 'motion/react';
import { Check, CircleAlert } from 'lucide-react';
import { create } from 'zustand';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

type Tone = 'default' | 'success' | 'danger';
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}

const useToasts = create<{ items: ToastItem[] }>(() => ({ items: [] }));
let seq = 0;

/** 화면 아래에 잠깐 뜨는 알림 */
export function toast(message: string, tone: Tone = 'default') {
  const id = ++seq;
  useToasts.setState((s) => ({ items: [...s.items.slice(-2), { id, message, tone }] }));
  window.setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), 3200);
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[120] flex flex-col items-center gap-2 px-4"
      style={{ bottom: 'max(1rem, env(safe-area-inset-bottom))' }}
    >
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96, transition: { duration: 0.15 } }}
            transition={spring.smooth}
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border border-border-strong bg-surface-2 px-4 py-2.5 text-sm shadow-[0_12px_32px_rgb(0_0_0/0.25)]"
          >
            {t.tone === 'success' && <Check className="size-4 shrink-0 text-success" />}
            {t.tone === 'danger' && <CircleAlert className="size-4 shrink-0 text-danger" />}
            <span className={cn(t.tone === 'danger' && 'text-text')}>{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
