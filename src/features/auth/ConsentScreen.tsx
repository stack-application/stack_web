import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { UserAvatar } from '@/components/UserAvatar';
import { LegalContent } from '@/legal/LegalContent';
import { PRIVACY, PRIVACY_VERSION, TERMS, TERMS_VERSION, type LegalDocument } from '@/legal/documents';
import { useIntro } from '@/layout/intro';
import { spring } from '@/lib/motion';
import { acceptTerms, declineTerms, signOut } from './api';
import { AuthLayout } from './AuthLayout';
import { meKey, type MyProfile } from './useMe';

/** 현재 약관 버전에 동의하지 않았으면 true */
export function needsConsent(me: MyProfile) {
  return !me.agreedAt || me.termsVersion !== TERMS_VERSION || me.privacyVersion !== PRIVACY_VERSION;
}

type Key = 'terms' | 'privacy' | 'age';

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { ...spring.gentle, delay },
});

/** 로그인 후 약관 동의 — 동의하기 전에는 앱을 쓸 수 없다 */
export function ConsentScreen({ me }: { me: MyProfile }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const firstTime = !me.agreedAt;
  const [checked, setChecked] = useState<Record<Key, boolean>>({ terms: false, privacy: false, age: !firstTime });
  const [doc, setDoc] = useState<LegalDocument | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [pending, setPending] = useState<'accept' | 'decline' | null>(null);

  const all = checked.terms && checked.privacy && checked.age;
  const set = (k: Key) => (v: boolean) => setChecked((c) => ({ ...c, [k]: v }));

  const accept = async () => {
    setPending('accept');
    try {
      await acceptTerms(TERMS_VERSION, PRIVACY_VERSION, checked.age);
      useIntro.getState().arm(); // 동의 화면이 사라지고 앱 전체가 부드럽게 나타남
      qc.setQueryData<MyProfile>(meKey(me.id), (p) =>
        p ? { ...p, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, agreedAt: new Date().toISOString() } : p,
      );
      toast(firstTime ? `환영해요, ${me.displayName} 님!` : '동의해 주셔서 감사해요.', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
      setPending(null);
    }
  };

  const decline = async () => {
    setPending('decline');
    try {
      if (firstTime) await declineTerms();
      else await signOut();
      navigate('/', { replace: true });
      toast(firstTime ? '계정을 삭제했어요. 언제든 다시 찾아 주세요.' : '로그아웃했어요.');
    } catch (e) {
      toast((e as Error).message, 'danger');
      setPending(null);
    }
  };

  const items: { key: Key; label: string; doc?: LegalDocument }[] = [
    { key: 'terms', label: 'Stack 이용약관 동의', doc: TERMS },
    { key: 'privacy', label: '개인정보 수집·이용 동의', doc: PRIVACY },
    { key: 'age', label: '만 14세 이상이에요' },
  ];

  return (
    <AuthLayout back={false}>
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98, filter: 'blur(6px)' }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
        transition={spring.gentle}
        className="rounded-3xl border border-border bg-surface/80 px-6 pt-8 pb-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)] backdrop-blur-xl sm:px-8"
      >
        <motion.div {...rise(0.05)} className="flex items-center gap-3">
          <UserAvatar name={me.displayName} url={me.avatarUrl} className="size-11 text-base" />
          <div className="min-w-0">
            <p className="truncate text-sm text-text-muted">{me.displayName} 님,</p>
            <h1 className="text-xl font-semibold tracking-tight">{firstTime ? '시작하기 전에 확인해 주세요' : '약관이 바뀌었어요'}</h1>
          </div>
        </motion.div>

        <motion.div {...rise(0.12)} className="mt-7 rounded-2xl border border-border bg-bg/60 p-4">
          <Checkbox
            size="lg"
            checked={all}
            onChange={(v) => setChecked({ terms: v, privacy: v, age: v })}
            className="w-full"
          >
            <span className="text-[15px] font-semibold">모두 동의해요</span>
          </Checkbox>
        </motion.div>

        <motion.ul {...rise(0.18)} className="mt-3 flex flex-col">
          {items.map((it) => (
            <li key={it.key} className="flex items-center gap-2 py-2 pl-4">
              <Checkbox checked={checked[it.key]} onChange={set(it.key)} className="flex-1">
                <span className="text-[14px]">
                  <span className="mr-1.5 text-accent">필수</span>
                  {it.label}
                </span>
              </Checkbox>
              {it.doc && (
                <button
                  type="button"
                  onClick={() => setDoc(it.doc!)}
                  className="flex h-8 shrink-0 items-center gap-0.5 rounded-lg px-2 text-[13px] text-text-subtle transition-colors hover:bg-surface-2 hover:text-text"
                >
                  보기
                  <ChevronRight className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </motion.ul>

        <motion.div {...rise(0.24)} className="mt-6 flex flex-col gap-1.5">
          <Button variant="primary" className="h-11 text-[15px]" disabled={!all || pending === 'decline'} loading={pending === 'accept'} onClick={accept}>
            동의하고 시작하기
          </Button>
          <Button
            variant="ghost"
            className="h-10 text-[13px]"
            disabled={!!pending}
            onClick={() => (firstTime ? setConfirmDecline(true) : void decline())}
          >
            {firstTime ? '동의하지 않을래요' : '나중에 할게요 (로그아웃)'}
          </Button>
        </motion.div>
      </motion.div>

      <Dialog open={!!doc} onClose={() => setDoc(null)} title={doc?.title ?? ''} wide>
        {doc && <LegalContent doc={doc} />}
      </Dialog>

      <Dialog
        open={confirmDecline}
        onClose={() => setConfirmDecline(false)}
        dismissable={pending !== 'decline'}
        title="동의하지 않고 나갈까요?"
        description="필수 항목에 동의하지 않으면 Stack 을 이용할 수 없어요. 방금 만들어진 계정과 Google 에서 받은 정보는 바로 삭제돼요."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmDecline(false)} disabled={pending === 'decline'}>
            돌아가기
          </Button>
          <Button variant="danger" loading={pending === 'decline'} onClick={decline}>
            삭제하고 나가기
          </Button>
        </div>
      </Dialog>
    </AuthLayout>
  );
}
