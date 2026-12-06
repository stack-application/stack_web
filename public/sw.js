// Stack 서비스 워커: 앱 설치(PWA) · 빠른 시작 · 끊겼을 때 첫 화면 · 기기 알림.
//
// 캐시 (같은 사이트의 GET 만. 서버 데이터 · 로그인 · 사진 저장소는 캐시하지 않음):
//   · 화면(문서 이동): 먼저 네트워크 → 끊기면 저장해 둔 index.html (앱이 뜨고, 데이터는 다시 연결되면)
//   · assets/ (빌드 결과, 이름에 해시): 캐시 우선 (바뀌면 이름이 달라짐)
//   · 그 밖의 정적 파일(아이콘 등): 캐시를 먼저 보여 주고 뒤에서 새로 받아 둠
//   · 개발 서버(localhost)에서는 캐시하지 않음 (고친 코드가 바로 보이게)
//
// 기기 알림 (아래):
// 알림 내용은 서버 함수가 암호화해 보낸 { title, body, url, tag, icon, read } (url 은 앱 시작 경로 기준, 앞에 / 없음)
//   tag: 같은 글의 알림은 같은 tag → 새 알림이 이전 것을 대신함 (내용에 "○○님 외 N명" 으로 합쳐짐)
//   read: { endpoint, id, token } — "읽음으로 표시" 를 누르면 서버 함수로 보냄 (서명으로만 확인)

const VERSION = 'v1';
const SHELL = `stack-shell-${VERSION}`;
const ASSETS = `stack-assets-${VERSION}`;
const STATIC = `stack-static-${VERSION}`;
const DEV = ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname);

self.addEventListener('install', (event) => {
  self.skipWaiting();
  if (DEV) return;
  // 끊겼을 때 띄울 앱 첫 화면
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.add(new Request(new URL('./', self.registration.scope).href, { cache: 'reload' })))
      .catch(() => {}),
  );
});
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      // 예전 버전 캐시 정리
      const keep = [SHELL, ASSETS, STATIC];
      for (const k of await caches.keys()) if (k.startsWith('stack-') && !keep.includes(k)) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener('fetch', (event) => {
  if (DEV) return;
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  // 화면 이동: 네트워크 먼저, 끊기면 앱 첫 화면 (최신 첫 화면은 저장해 둠)
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          // GitHub Pages 는 모르는 주소에 404 상태로 앱을 줌 → 그래도 앱 첫 화면이므로 저장하지는 않고 그대로
          if (res.ok && url.href === new URL('./', self.registration.scope).href) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(new URL('./', self.registration.scope).href, copy)).catch(() => {});
          }
          return res;
        } catch {
          return (await caches.match(new URL('./', self.registration.scope).href)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  const path = url.href.slice(self.registration.scope.length);
  // 빌드 결과 (해시 이름): 캐시 우선
  if (path.startsWith('assets/')) {
    event.respondWith(
      (async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          const copy = res.clone();
          caches.open(ASSETS).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })(),
    );
    return;
  }

  // 정적 파일 (아이콘 · 이모지 목록 등): 있으면 바로, 뒤에서 새로 받아 둠. 서비스 워커 · 매니페스트는 늘 새로
  if (path === 'sw.js' || path === 'manifest.webmanifest') return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(STATIC);
      const hit = await cache.match(req);
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        })
        .catch(() => hit ?? Response.error());
      return hit ?? fresh;
    })(),
  );
});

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
  // 상태 표시줄 · 알림 귀퉁이의 작은 아이콘: 안드로이드는 투명 바탕의 흰 모양만 쓰므로 로고 모양 그대로 (색이 있는 앱 아이콘이면 네모로 보임)
  const badgeIcon = new URL('badge-96.png', scope()).href;
  event.waitUntil(
    (async () => {
      // 사이트를 지금 보고 있으면(창이 앞에 있고 보임) 화면 위 알림으로 대신 → 기기 알림은 안 띄움.
      // 아이폰 · 사파리는 알림 없이 받은 푸시가 쌓이면 구독을 끊을 수 있어 늘 띄움
      const ua = self.navigator.userAgent;
      const strict = /iPhone|iPad|iPod/.test(ua) || (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua));
      if (!strict) {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (wins.some((w) => w.focused && w.visibilityState === 'visible' && w.url.startsWith(scope()))) return;
      }
      return self.registration.showNotification(title, {
        body,
        // 보낸 사람 사진(원형) · Stack 로고(둥근 사각형). 못 만들면 원래 그림 → Stack 아이콘
        icon: (await shapedIcon(data.avatar)) ?? safeHttps(data.icon) ?? appIcon,
        badge: badgeIcon,
        tag,
        // 같은 글의 알림을 바꿔 끼울 때도 다시 알려 줌
        renotify: !!tag,
        lang: 'ko',
        actions: read ? [{ action: 'read', title: '읽음으로 표시' }] : [],
        data: { url: safePath(data.url), read },
      });
    })(),
  );
});

// 브라우저가 알림 구독을 바꾸거나 만료시키면: 같은 키로 다시 구독하고 열린 창에 알림 → 창이 서버에 새 주소를 저장
// (창이 없으면 다음에 Stack 을 열 때 앱이 맞춰 저장함)
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
        if (key && !event.newSubscription) await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      } catch {
        /* 다시 구독하지 못하면 다음에 앱이 열릴 때 맞춤 */
      }
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) w.postMessage({ type: 'stack-push-changed' });
    })(),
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
