// Stack 기기 알림 (백그라운드). 캐시 · 오프라인 기능은 없음 — 알림 받기 · 누르면 열기 · 읽음으로 표시만.
// 알림 내용은 서버 함수가 암호화해 보낸 { title, body, url, tag, icon, read } (url 은 앱 시작 경로 기준, 앞에 / 없음)
//   tag: 같은 글의 알림은 같은 tag → 새 알림이 이전 것을 대신함 (내용에 "○○님 외 N명" 으로 합쳐짐)
//   read: { endpoint, id, token } — "읽음으로 표시" 를 누르면 서버 함수로 보냄 (서명으로만 확인)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const scope = () => self.registration.scope;
// 앱 안 주소만 (다른 곳으로 열리지 않게)
const safePath = (url) => (typeof url === 'string' && /^[A-Za-z0-9/_-]{0,200}$/.test(url) ? url : '');
const safeHttps = (url) => (typeof url === 'string' && /^https:\/\/[^\s"'<>]{1,500}$/.test(url) ? url : null);
const READ_ENDPOINT = /^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/push$/;

// ── 알림 그림: 사람은 원형, Stack 은 둥근 사각형 (앱과 같은 모양) ──
// 알림은 그림을 네모 그대로 보여 주므로 여기서 깎아서 data: 주소로 넘김. 실패하면 원래 주소 그대로
const SIZE = 192;
const toDataUrl = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(bin)}`;
};
const luminance = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
async function loadBitmap(url) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 3000);
  try {
    const res = await fetch(url, { mode: 'cors', signal: ac.signal });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
async function shapedIcon(a) {
  if (!a || typeof a !== 'object' || typeof OffscreenCanvas === 'undefined') return null;
  try {
    const canvas = new OffscreenCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    if (a.shape === 'circle') ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, SIZE, SIZE, SIZE * 0.25);
    ctx.clip();
    // Google 프로필 사진은 작은 크기(s96)로 오므로 선명하게 큰 크기로
    const url = safeHttps(a.url)?.replace(/^(https:\/\/lh3\.googleusercontent\.com\/.*)=s\d+-c$/, '$1=s192-c');
    const bmp = url ? await loadBitmap(url) : null;
    if (bmp) {
      // 가운데를 꽉 채워 (잘라서)
      const k = Math.max(SIZE / bmp.width, SIZE / bmp.height);
      const w = bmp.width * k;
      const h = bmp.height * k;
      ctx.drawImage(bmp, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
    } else {
      // 사진이 없으면 첫 글자 + 색 (글자색은 배경 밝기에 맞춤)
      const color = typeof a.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(a.color) ? a.color : '#4169FF';
      const letter = typeof a.letter === 'string' && a.letter ? [...a.letter][0] : 'S';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = luminance(color) > 0.45 ? '#101214' : '#ffffff';
      ctx.font = `600 ${Math.round(SIZE * 0.46)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, SIZE / 2, SIZE / 2 + SIZE * 0.03);
    }
    return await toDataUrl(await canvas.convertToBlob({ type: 'image/png' }));
  } catch {
    return null;
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title.slice(0, 80) : 'Stack';
  const body = typeof data.body === 'string' ? data.body.slice(0, 300) : '';
  const tag = typeof data.tag === 'string' ? data.tag.slice(0, 64) : undefined;
  const read =
    data.read && typeof data.read === 'object' && READ_ENDPOINT.test(String(data.read.endpoint)) && typeof data.read.id === 'string' && typeof data.read.token === 'string'
      ? { endpoint: data.read.endpoint, id: data.read.id, token: data.read.token }
      : null;
  const appIcon = new URL('icon-192.png', scope()).href;
  event.waitUntil(
    (async () => self.registration.showNotification(title, {
      body,
      // 보낸 사람 사진(원형) · Stack 로고(둥근 사각형). 못 만들면 원래 그림 → Stack 아이콘
      icon: (await shapedIcon(data.avatar)) ?? safeHttps(data.icon) ?? appIcon,
      badge: appIcon,
      tag,
      // 같은 글의 알림을 바꿔 끼울 때도 다시 알려 줌
      renotify: !!tag,
      lang: 'ko',
      actions: read ? [{ action: 'read', title: '읽음으로 표시' }] : [],
      data: { url: safePath(data.url), read },
    }))(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};

  // 읽음으로 표시: 창을 열지 않고 서버에만 알림
  if (event.action === 'read') {
    if (data.read) {
      event.waitUntil(
        fetch(data.read.endpoint, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ read: { id: data.read.id, token: data.read.token } }),
        }).catch(() => {}),
      );
    }
    return;
  }

  const path = safePath(data.url);
  const target = new URL(path, scope()).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // 열려 있는 Stack 창이 있으면 그 창에서 (새로고침 없이) 이동
      const win = wins.find((w) => w.url.startsWith(scope()));
      if (win) {
        await win.focus();
        win.postMessage({ type: 'stack-open', path });
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
