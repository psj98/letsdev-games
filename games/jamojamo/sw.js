// 자모자모 오프라인 지원: 한 번 열어 본 뒤에는 인터넷이 없어도 열려요.
// 게임 화면(/games/jamojamo/)과 홈 화면 아이콘으로 여는 주소(/g/jamojamo/) 두 곳에 등록돼요.
// - 화면(HTML)과 단어 파일: 먼저 인터넷에서 받고, 안 되면 저장해 둔 것을 써요 (늘 최신)
// - 글꼴·아이콘·스타일: 저장해 둔 것을 바로 쓰고, 뒤에서 새로 받아 둬요
// 파일 목록을 바꿀 때만 VERSION 을 올려요.
const VERSION = 'jamojamo-v2';
const PRECACHE = [
  '/g/jamojamo/',
  '/games/jamojamo/index.html',
  '/games/jamojamo/words.js',
  '/games/jamojamo/fonts/body.woff2',
  '/games/jamojamo/fonts/title.woff2',
  '/games/jamojamo/icon-192.png',
  '/games/jamojamo/manifest.webmanifest',
  '/games.js',
  '/share.js',
  '/fonts/fonts.css',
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

async function networkFirst(req) {
  const c = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(e) {
  const c = await caches.open(VERSION);
  const hit = await c.match(e.request);
  const net = fetch(e.request).then(res => { if (res.ok) c.put(e.request, res.clone()); return res; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/_vercel/')) return;
  if (req.mode === 'navigate' || fresh.test(url.pathname)) e.respondWith(networkFirst(req));
  else if (keep.test(url.pathname)) e.respondWith(staleWhileRevalidate(e));
});
