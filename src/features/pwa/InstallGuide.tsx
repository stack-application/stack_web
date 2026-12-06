import { motion } from 'motion/react';
import { AppWindow, Download, Ellipsis, EllipsisVertical, ExternalLink, Link2, Menu, MonitorDown, Share, SquarePlus } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { IosPointer, IosSteps, iosKind, type IosKind } from './IosGuide';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { spring } from '@/lib/motion';
import { openInBrowser, type InstallEnv } from './install';

/** 화면 속 버튼 모양 (안내 문장 안에 그 아이콘을 그대로) */
function Key({ children }: { children: ReactNode }) {
  return (
    <span className="mx-0.5 inline-grid size-6 translate-y-[3px] place-items-center rounded-md border border-border-strong bg-surface-2 text-text [&_svg]:size-3.5">
      {children}
    </span>
  );
}

const STEPS: Partial<Record<InstallEnv, ReactNode[]>> = {
  ios: [
    <>
      주소창 옆 <Key><Share /></Key> 공유 버튼을 눌러요. 안 보이면 <Key><Ellipsis /></Key> 를 먼저 눌러요.
    </>,
    <>
      목록을 내려 <Key><SquarePlus /></Key> <b>홈 화면에 추가</b>를 골라요.
    </>,
    <>
      오른쪽 위 <b>추가</b>를 누르면 끝이에요.
    </>,
  ],
  android: [
    <>
      오른쪽 위 <Key><EllipsisVertical /></Key> 메뉴를 눌러요.
    </>,
    <>
      <Key><Download /></Key> <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 골라요.
    </>,
    <>
      <b>설치</b>를 누르면 끝이에요.
    </>,
  ],
  samsung: [
    <>
      아래쪽 <Key><Menu /></Key> 메뉴를 눌러요.
    </>,
    <>
      <Key><SquarePlus /></Key> <b>페이지 추가</b>를 누르고 <b>홈 화면</b>을 골라요.
    </>,
    <>
      <b>추가</b>를 누르면 끝이에요.
    </>,
  ],
  desktop: [
    <>
      주소창 오른쪽의 <Key><MonitorDown /></Key> 설치 아이콘을 눌러요.
    </>,
    <>
      안 보이면 <Key><EllipsisVertical /></Key> 메뉴에서 <b>설치</b>가 들어간 항목을 찾아요.
    </>,
    <>
      <b>설치</b>를 누르면 끝이에요.
    </>,
  ],
  'mac-safari': [
    <>
      화면 맨 위 메뉴 막대에서 <b>파일</b>을 눌러요.
    </>,
    <>
      <Key><AppWindow /></Key> <b>Dock에 추가</b>를 골라요.
    </>,
    <>
      <b>추가</b>를 누르면 끝이에요.
    </>,
  ],
  'inapp-ios': [
    <>
      화면 아래나 위의 <Key><Ellipsis /></Key> 또는 <Key><Share /></Key> 버튼을 눌러요.
    </>,
    <>
      <b>기본 브라우저로 열기</b>처럼 밖에서 여는 항목을 골라요.
    </>,
    <>
      열린 화면의 설정에서 다시 <b>설치하기</b>를 눌러요.
    </>,
  ],
};

const DESC: Record<InstallEnv, string> = {
  ios: '홈 화면에 추가하면 앱처럼 바로 열 수 있어요.',
  android: '설치하면 홈 화면에서 앱처럼 바로 열 수 있어요.',
  samsung: '설치하면 홈 화면에서 앱처럼 바로 열 수 있어요.',
  desktop: '설치하면 작업 표시줄이나 바탕 화면에서 바로 열 수 있어요.',
  'mac-safari': '설치하면 Dock 에서 앱처럼 바로 열 수 있어요.',
  'inapp-kakao': '다른 앱 안에서 열린 화면이라 여기서는 설치할 수 없어요. 브라우저로 열어서 설치해 주세요.',
  'inapp-android': '다른 앱 안에서 열린 화면이라 여기서는 설치할 수 없어요. 브라우저로 열어서 설치해 주세요.',
  'inapp-ios': '다른 앱 안에서 열린 화면이라 여기서는 설치할 수 없어요. 브라우저로 열어서 설치해 주세요.',
  unsupported: '지금 브라우저는 앱 설치를 지원하지 않아요. 다른 브라우저로 이 주소를 열면 설치할 수 있어요.',
};

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast('링크를 복사했어요', 'success');
  } catch {
    toast('복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요.', 'danger');
  }
}

/** 브라우저가 설치 창을 띄워 주지 않을 때: 이 기기에서 설치하는 방법을 차례로 */
export function InstallGuide({ open, onClose, env }: { open: boolean; onClose: () => void; env: InstallEnv }) {
  const steps = STEPS[env];
  const canOpen = env === 'inapp-kakao' || env === 'inapp-android';
  const canCopy = env.startsWith('inapp') || env === 'unsupported';
  // 아이폰 · 아이패드: 그림으로 한 단계씩 + 실제 화면에 화살표
  const ios = env === 'ios';
  const [kind] = useState<IosKind>(() => (typeof navigator !== 'undefined' ? iosKind() : 'safari'));
  const [pointing, setPointing] = useState(false);
  const stopPointing = useCallback(() => setPointing(false), []);
  if (ios)
    return (
      <>
        <Dialog open={open} onClose={onClose} title="홈 화면에 Stack 추가하기" description="세 번만 누르면 앱처럼 쓸 수 있어요.">
          <IosSteps
            key={open ? 'open' : 'closed'}
            kind={kind}
            onClose={onClose}
            onTry={() => {
              onClose();
              setPointing(true);
            }}
          />
        </Dialog>
        <IosPointer kind={kind} show={pointing} onDone={stopPointing} />
      </>
    );
  return (
    <Dialog open={open} onClose={onClose} title="Stack 앱 설치" description={DESC[env]}>
      {steps && (
        <ol className="flex flex-col gap-2.5">
          {steps.map((s, i) => (
            <motion.li
              key={i}
              className="flex gap-3 rounded-xl border border-border bg-bg/40 px-3.5 py-3"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.smooth, delay: 0.05 + i * 0.05 }}
            >
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-on-accent">{i + 1}</span>
              <p className="min-w-0 flex-1 text-[14px] leading-relaxed [&_b]:font-semibold">{s}</p>
            </motion.li>
          ))}
        </ol>
      )}
      <div className={`${steps ? 'mt-5' : ''} flex flex-wrap justify-end gap-2`}>
        <Button variant="ghost" onClick={onClose}>
          닫기
        </Button>
        {canCopy && (
          <Button variant={canOpen ? 'secondary' : 'primary'} icon={<Link2 className="size-4" />} onClick={() => void copyLink()}>
            링크 복사
          </Button>
        )}
        {canOpen && (
          <Button variant="primary" icon={<ExternalLink className="size-4" />} onClick={() => openInBrowser(env)} data-autofocus>
            브라우저로 열기
          </Button>
        )}
      </div>
    </Dialog>
  );
}
