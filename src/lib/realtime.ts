import type { RealtimeChannel, RealtimeChannelOptions } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * 끊겨도 놓치지 않는 실시간 구독.
 * 실시간은 연결된 동안의 변경만 알려 줌 → 휴대폰이 잠들거나 · 인터넷이 잠깐 끊기거나 · 서버가 연결을 끊었다 다시 붙으면
 * 그 사이 변경은 영영 안 옴 (화면이 예전 내용에 멈춤). 그래서
 * - 다시 연결되면(두 번째 SUBSCRIBED 부터) resync → 그 구독이 맡은 내용을 새로 불러옴
 * - 오류로 끊기면(CHANNEL_ERROR · TIMED_OUT — 만료된 로그인 토큰으로 다시 붙으려 한 때 등) 잠시 뒤 처음부터 새로 연결
 *
 * 쓰는 법 (useEffect 안에서, 정리 함수를 그대로 돌려줌):
 *   return live(`comments:${postId}`, (ch) => ch.on('postgres_changes', {...}, refresh), refresh);
 */
export function live(name: string, build: (ch: RealtimeChannel) => RealtimeChannel, resync: () => void, opts?: RealtimeChannelOptions): () => void {
  let channel: RealtimeChannel | null = null;
  let stopped = false;
  let joined = false;
  let tries = 0;
  let timer: number | undefined;

  const open = () => {
    // 같은 이름 채널을 두 번 열면 오류 → 열 때마다 다른 이름
    channel = build(supabase.channel(`${name}:${crypto.randomUUID().slice(0, 8)}`, opts));
    channel.subscribe((status) => {
      if (stopped) return;
      if (status === 'SUBSCRIBED') {
        if (joined) resync();
        joined = true;
        tries = 0;
      } else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && timer === undefined) {
        timer = window.setTimeout(
          () => {
            timer = undefined;
            if (stopped) return;
            const old = channel;
            channel = null;
            if (old) void supabase.removeChannel(old);
            open();
          },
          Math.min(30_000, 2_000 * 2 ** Math.min(tries++, 4)),
        );
      }
    });
  };
  open();

  return () => {
    stopped = true;
    window.clearTimeout(timer);
    if (channel) void supabase.removeChannel(channel);
  };
}
