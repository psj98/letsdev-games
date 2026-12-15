// 자모자모 오프라인 지원: 한 번 열어 본 뒤에는 인터넷이 없어도 열려요.
// 게임 화면(/games/jamojamo/)과 홈 화면 아이콘으로 여는 주소(/g/jamojamo/) 두 곳에 등록돼요.
// - 화면(HTML)과 단어 파일: 먼저 인터넷에서 받고, 안 되거나 3초 안에 안 오면 저장해 둔 것을 써요
//   (느린 인터넷에서도 바로 열리고, 늦게 온 새 파일은 저장해 뒀다가 다음에 써요)
// - 글꼴·아이콘·스타일: 저장해 둔 것을 바로 쓰고, 뒤에서 새로 받아 둬요
// - 정답 묶음(words/N.js)은 날마다 다른 파일이라 목록에 없어요. 게임이 오늘·다음 묶음을 저장해 달라고 알려 줘요
// 파일 목록을 바꿀 때만 VERSION 을 올려요.
const VERSION = 'jamojamo-v6';
const PRECACHE = [
  '/g/jamojamo/',
  '/games/jamojamo/',
  '/games/jamojamo/index.html',
  '/games/jamojamo/valid.js',
  '/games/jamojamo/fonts/body.woff2',
  '/games/jamojamo/fonts/title.woff2',
  '/games/jamojamo/fonts/title-extra-1.woff2',
  '/games/jamojamo/fonts/title-extra-2.woff2',
  '/games/jamojamo/fonts/title-extra-3.woff2',
  '/games/jamojamo/fonts/title-extra-4.woff2',
  '/games/jamojamo/fonts/title-extra-5.woff2',
  '/games/jamojamo/fonts/title-extra-6.woff2',
  '/games/jamojamo/icon-192.png',
  '/games/jamojamo/manifest.webmanifest',
  '/games.js',
  '/share.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => Promise.all(PRECACHE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('jamojamo-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const fresh = /\/$|\.html$|\.js$|\.webmanifest$/; // 최신이 중요한 것
const keep = /\.(woff2|css|png|jpg|webp|svg|ico)$/;  // 잘 안 바뀌는 것

const TIMEOUT = 3000; // 이만큼 기다려도 안 오면 저장해 둔 것을 먼저 보여 줘요

async function networkFirst(e) {
  const req = e.request, c = await caches.open(VERSION);
  const net = fetch(req).then(res => {
    if (res.ok) return c.put(req, res.clone()).then(() => res, () => res);
    return res;
  });
  e.waitUntil(net.catch(() => {})); // 늦게 와도 끝까지 받아서 저장해 둬요
  const hit = () => c.match(req, { ignoreSearch: true });
  let timer;
  const slow = new Promise(r => { timer = setTimeout(r, TIMEOUT); })
    .then(hit).then(h => h || net); // 저장해 둔 게 없으면 계속 기다려요
  try {
    return await Promise.race([net, slow]);
  } catch (err) {
    const h = await hit();
    if (h) return h;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function staleWhileRevalidate(e) {
  const c = await caches.open(VERSION);
  const hit = await c.match(e.request);
  const net = fetch(e.request).then(res => { if (res.ok) c.put(e.request, res.clone()); return res; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

// 게임이 보낸 정답 묶음 주소를 저장해 둬요 (자모자모 words/N.js 만)
self.addEventListener('message', e => {
  const list = e.data?.keep;
  if (!Array.isArray(list)) return;
  const ok = list.filter(u => { try { const x = new URL(u); return x.origin === location.origin && /^\/games\/jamojamo\/words\/\d+\.js$/.test(x.pathname); } catch { return false; } });
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(ok.map(u => c.match(u).then(h => h || c.add(u)).catch(() => {})))));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/_vercel/')) return;
  if (req.mode === 'navigate' || fresh.test(url.pathname)) e.respondWith(networkFirst(e));
  else if (keep.test(url.pathname)) e.respondWith(staleWhileRevalidate(e));
});
