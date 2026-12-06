import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { StackLogo } from '@/components/StackLogo';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { InstallGuide } from './InstallGuide';
import { installEnv, promptInstall, useInstall, type InstallEnv } from './install';

/** 이 기기에서 한 번 물어봤는지 (설치하기 · 나중에 어느 쪽이든 다시 안 물음 — 설정 > 앱으로 설치에서 언제든) */
const ASKED = 'stack:install-asked';

/**
 * 처음 들어왔을 때 한 번: 앱으로 설치할지 묻는 창.
 * 화면이 다 뜨고 조금 뒤에 (브라우저 설치 창 신호도 그 사이에 옴). 이미 앱으로 열었으면 안 물음.
 * 설치하기 → 브라우저 설치 창, 없으면 기기에 맞춘 안내 창.
 */
export function InstallAsk() {
  const installed = useInstall((s) => s.installed);
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  const [env, setEnv] = useState<InstallEnv>('desktop');

  useEffect(() => {
    if (installed) {
      setOpen(false);
      return;
    }
    try {
      if (localStorage.getItem(ASKED)) return;
    } catch {
      return;
    }
    const t = window.setTimeout(() => setOpen(true), 3000);
    return () => window.clearTimeout(t);
  }, [installed]);

  const close = () => {
    try {
      localStorage.setItem(ASKED, String(Date.now()));
    } catch {
      // 저장이 안 되는 브라우저면 이번만 닫힘
    }
    setOpen(false);
  };
  const install = async () => {
    close();
    if (useInstall.getState().prompt) {
      if (await promptInstall()) toast('Stack 을 설치했어요.', 'success');
      return;
    }
    setEnv(installEnv());
    setGuide(true);
  };

  return (
    <>
      <Dialog open={open} onClose={close} title="Stack 을 앱으로 설치할까요?" description="홈 화면이나 작업 표시줄에서 앱처럼 바로 열 수 있어요.">
        <div className="flex flex-col items-center pb-1">
          <span className="grid size-16 place-items-center rounded-[22px] border border-border bg-bg text-text">
            <StackLogo className="size-8" />
          </span>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            나중에
          </Button>
          <Button variant="primary" icon={<Download className="size-4" />} onClick={() => void install()} data-autofocus>
            설치하기
          </Button>
        </div>
        <p className="mt-3 text-right text-[12px] text-text-subtle">나중에 설정 &gt; 앱으로 설치에서도 할 수 있어요.</p>
      </Dialog>
      <InstallGuide open={guide} onClose={() => setGuide(false)} env={env} />
    </>
  );
}
