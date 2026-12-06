import { useQueryClient } from '@tanstack/react-query';
import { profileHref } from '@/features/profile/publicProfile';
import { Link } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { UserAvatar } from '@/components/UserAvatar';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { useAuth } from '@/features/auth/session';
import { suspendUser, useIsSiteAdmin, useSuspensions } from '@/features/reports/api';
import { ReportsPanel } from '@/features/reports/ReportsPanel';
import { spring } from '@/lib/motion';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { useDocumentTitle } from '@/hooks/usePageTitle';

type Tab = 'reports' | 'suspensions';

/** 사이트 운영 (/admin): 모든 신고 · 이용 제한. 사이트 운영자가 아니면 없는 화면처럼 */
export function AdminPage() {
  const ready = useAuth((s) => s.ready);
  const admin = useIsSiteAdmin();
  // 운영자가 아니면 없는 화면처럼 (제목도)
  useDocumentTitle(admin.data ? '운영 - Stack' : null);
  const [tab, setTab] = useState<Tab>('reports');
  if (!ready || admin.isPending) return null;
  if (!admin.data) return <NotFoundPage />;

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <div className="flex items-center gap-2.5">
        <ShieldCheck className="size-6 text-accent" />
        <h1 className="text-2xl font-semibold tracking-tight">운영</h1>
      </div>
      <p className="mt-1.5 text-[15px] text-text-muted">모든 Stack 의 신고를 처리하고, 이용을 제한해요.</p>

      <SegmentedControl
        label="운영 메뉴"
        value={tab}
        onChange={setTab}
        className="mt-6"
        segments={[
          { value: 'reports', label: '신고' },
          { value: 'suspensions', label: '이용 제한' },
        ]}
      />

      <div className="mt-5">
        <Swap id={tab}>{tab === 'reports' ? <ReportsPanel stackId={null} siteAdmin /> : <Suspensions />}</Swap>
      </div>
    </div>
  );
}

function Suspensions() {
  const qc = useQueryClient();
  const list = useSuspensions(true);
  const items = list.data ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <Swap id={list.isPending ? 'loading' : items.length ? 'list' : 'empty'}>
      {list.isPending ? (
        <div className="h-24" aria-busy />
      ) : !items.length ? (
        <p className="rounded-2xl border border-dashed border-border-strong px-6 py-12 text-center text-[13px] text-text-subtle">이용 제한 중인 사람이 없어요.</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface">
          <AnimatePresence initial={false}>
            {items.map((s) => (
              <motion.li
                key={s.userId}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={spring.smooth}
                className="overflow-hidden border-b border-border last:border-b-0"
              >
                <div className="flex items-center gap-3 px-4 py-3">
                  <Link to={profileHref(s.handle)} aria-label={`${s.name} 프로필`} className="shrink-0 rounded-full">
                    <UserAvatar name={s.name} url={null} className="size-9 text-[13px]" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to={profileHref(s.handle)} className="block truncate text-[14px] font-medium hover:underline">
                      {s.name} <span className="font-normal text-text-subtle">@{s.handle}</span>
                    </Link>
                    <p className="truncate text-[12px] text-text-subtle tabular-nums">
                      {new Date(s.until).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} 까지
                      {s.reason && ` · ${s.reason}`}
                    </p>
                  </div>
                  <Button
                    className="h-8 px-3 text-[12px]"
                    loading={busy === s.userId}
                    onClick={async () => {
                      setBusy(s.userId);
                      try {
                        await suspendUser(qc, s.userId, null, '');
                        toast(`${s.name}님의 이용 제한을 풀었어요.`, 'success');
                      } catch (e) {
                        toast((e as Error).message, 'danger');
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    풀기
                  </Button>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Swap>
  );
}
