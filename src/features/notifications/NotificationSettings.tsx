import { useQueryClient } from '@tanstack/react-query';
import { BellRing, Laptop, Smartphone, Tablet, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Collapse } from '@/components/ui/Collapse';
import { Dialog } from '@/components/ui/Dialog';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUserId } from '@/features/auth/session';
import { Switch } from '@/features/widgets/inspector/fields';
import { formatPostDate } from '@/features/widgets/posts/postsConfig';
import { spring } from '@/lib/motion';
import { disablePush, enablePush, PUSH_KINDS, pushKey, pushSupport, removeDevice, savePushKinds, usePushDevices, usePushKinds } from './push';

/**
 * 알림 설정: 이 기기 알림(동의 후) · 받을 종류 · 알림 받는 기기.
 * 켜기를 누르면 같은 창 안에서 동의 화면으로 바뀜 (창을 겹쳐 띄우지 않음). consentFirst 면 동의 화면부터
 */
export function NotificationSettingsDialog({ open, onClose, consentFirst = false }: { open: boolean; onClose: () => void; consentFirst?: boolean }) {
  const [view, setView] = useState<'settings' | 'consent'>('settings');
  const [shown, setShown] = useState(false);
  // 열 때마다 처음 화면을 정함
  if (open !== shown) {
    setShown(open);
    if (open) setView(consentFirst ? 'consent' : 'settings');
  }
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: pushKey });
    if (consentFirst) onClose();
    else setView('settings');
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={view === 'consent' ? '기기 알림 켜기' : '알림 설정'}
      description={view === 'consent' ? '켜기 전에 아래 내용을 확인해 주세요.' : 'Stack 을 닫아 두어도 이 기기로 알림을 받을 수 있어요.'}
    >
      <Swap id={view}>
        {view === 'consent' ? (
          <PushConsent onCancel={() => (consentFirst ? onClose() : setView('settings'))} onDone={done} />
        ) : (
          <NotificationSettings onTurnOn={() => setView('consent')} />
        )}
      </Swap>
    </Dialog>
  );
}

function NotificationSettings({ onTurnOn }: { onTurnOn: () => void }) {
  const qc = useQueryClient();
  const uid = useUserId();
  const support = pushSupport();
  const devices = usePushDevices();
  const kinds = usePushKinds();
  const [busy, setBusy] = useState(false);
  const on = !!devices.data?.thisOn;

  const refresh = () => qc.invalidateQueries({ queryKey: pushKey });
  const turnOff = async () => {
    setBusy(true);
    try {
      await disablePush();
      toast('이 기기 알림을 껐어요.');
    } catch (e) {
      toast((e as Error).message, 'danger');
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 이 기기 */}
      <section className="rounded-xl border border-border bg-bg p-3.5">
        <Swap id={support !== 'ok' ? support : devices.isPending ? 'loading' : on ? 'on' : 'off'}>
          {support === 'unsupported' ? (
            <Note>이 브라우저에서는 기기 알림을 받을 수 없어요. 알림 목록은 그대로 쌓여요.</Note>
          ) : support === 'ios-install' ? (
            <Note>휴대폰에서는 Stack 을 홈 화면에 추가한 뒤, 거기서 열어 기기 알림을 켤 수 있어요.</Note>
          ) : support === 'not-ready' ? (
            <Note>기기 알림을 준비하고 있어요. 조금만 기다려 주세요.</Note>
          ) : devices.isPending ? (
            <div className="h-9" aria-busy />
          ) : (
            <Switch
              checked={on}
              disabled={busy}
              onChange={(v) => (v ? onTurnOn() : void turnOff())}
              label={
                <>
                  <BellRing className="size-3.5 text-text-muted" />이 기기에서 알림 받기
                </>
              }
              description={on ? '켜져 있어요. 끄면 이 기기 정보는 바로 지워져요.' : '켜기 전에 무엇을 저장하는지 알려 드려요.'}
            />
          )}
        </Swap>
      </section>

      {/* 받을 종류 */}
      <section className="flex flex-col gap-2.5">
        <h3 className="text-[13px] font-medium text-text-muted">기기로 받을 알림</h3>
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-bg p-3.5">
          {PUSH_KINDS.map((k) => {
            const checked = kinds.data?.includes(k.kind) ?? true;
            return (
              <Switch
                key={k.kind}
                checked={checked}
                disabled={!kinds.data || !uid}
                label={k.label}
                description={k.desc}
                onChange={(v) => {
                  const next = v ? [...(kinds.data ?? []), k.kind] : (kinds.data ?? []).filter((x) => x !== k.kind);
                  savePushKinds(qc, uid!, next).catch((e: Error) => toast(e.message, 'danger'));
                }}
              />
            );
          })}
        </div>
        <p className="text-[11px] text-text-subtle">알림 목록에는 꺼 둔 종류도 쌓여요.</p>
      </section>

      {/* 기기 목록 */}
      <AnimatePresence initial={false}>
        {!!devices.data?.devices.length && (
          <Collapse initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
            <section className="flex flex-col gap-2.5">
              <h3 className="text-[13px] font-medium text-text-muted">알림 받는 기기</h3>
              <ul className="flex flex-col rounded-xl border border-border bg-bg">
                <AnimatePresence initial={false}>
                  {devices.data.devices.map((d) => {
                    const mine = d.endpoint === devices.data.thisEndpoint;
                    const Icon = d.device === '휴대폰' ? Smartphone : d.device === '태블릿' ? Tablet : Laptop;
                    return (
                      <motion.li
                        key={d.id}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={spring.smooth}
                        className="overflow-hidden border-b border-border last:border-b-0"
                      >
                        <div className="flex items-center gap-3 px-3.5 py-2.5">
                          <Icon className="size-4 shrink-0 text-text-subtle" />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 text-[13px]">
                              {d.device || '기기'}
                              {mine && <span className="rounded-md bg-accent-soft px-1.5 text-[11px] font-medium text-accent">이 기기</span>}
                            </p>
                            <p className="text-[11px] text-text-subtle tabular-nums">
                              {formatPostDate(d.consentedAt, 'date')} 동의
                              {d.lastSentAt && ` · 마지막 알림 ${formatPostDate(d.lastSentAt, 'relative')}`}
                            </p>
                          </div>
                          <Tooltip label="이 기기 끄기" side="top">
                            <button
                              type="button"
                              aria-label="이 기기 끄기"
                              onClick={() => (mine ? turnOff() : removeDevice(d.id).then(refresh)).catch((e: Error) => toast(e.message, 'danger'))}
                              className="grid size-7 shrink-0 place-items-center rounded-md text-text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </Tooltip>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </section>
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 켜기 전 동의: 무엇을 받고 · 무엇을 저장하고 · 어떻게 끄는지. 체크해야 켤 수 있음 (체크 → 브라우저 허용 → 저장) */
function PushConsent({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const support = pushSupport();
  return (
    <div className="flex flex-col gap-4 text-[13px] leading-relaxed">
      <Item title="받는 알림">내 글의 댓글 · 내 댓글의 답글 · 나에게 단 답글 · 가입 신청(운영진) · 가입 승인. 종류마다 끌 수 있어요.</Item>
      <Item title="저장하는 정보">이 기기의 알림 수신 주소와 암호 키(브라우저가 만듦), 기기 종류(컴퓨터 · 휴대폰 · 태블릿), 동의한 시각.</Item>
      <Item title="전달 방법">
        알림 내용(누가 · 어떤 Stack · 댓글 앞부분)은 암호화되어 브라우저가 쓰는 알림 전달 서비스를 거쳐 이 기기로 와요. 전달 서비스는 내용을 볼 수 없어요.
      </Item>
      <Item title="끄기">
        언제든 알림 설정에서 끌 수 있고, 끄면 저장한 정보는 바로 지워요. 로그아웃하면 이 기기 알림도 함께 꺼져요. 자세한 내용은{' '}
        <a href={`${import.meta.env.BASE_URL}privacy`} target="_blank" rel="noreferrer" className="text-accent underline-offset-2 hover:underline">
          개인정보 처리방침
        </a>
        에 있어요.
      </Item>
      <Checkbox checked={agree} onChange={setAgree} className="mt-1">
        <span className="text-[13px]">위 내용을 확인했고, 기기 알림을 받는 데 동의해요.</span>
      </Checkbox>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          취소
        </Button>
        <Button
          variant="primary"
          disabled={!agree || support !== 'ok'}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await enablePush();
              toast('이 기기에서 알림을 받아요.');
              onDone();
            } catch (e) {
              toast((e as Error).message, 'danger');
            } finally {
              setBusy(false);
            }
          }}
        >
          동의하고 켜기
        </Button>
      </div>
    </div>
  );
}

function Item({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-medium text-text">{title}</p>
      <p className="mt-0.5 text-text-muted">{children}</p>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] text-text-muted">{children}</p>;
}
