// letsdev.games 서비스 워커: 한 번 열어 본 사이트·게임 파일을 이 기기에 저장해 두고,
// 다시 열 때 빠르게, 인터넷이 끊겨도 열리게 해요.
// - 페이지·스크립트·게임 파일: 먼저 인터넷에서 새로 받고, 안 되거나 3초 안에 안 오면 저장해 둔 걸 써요
//   (늦게 온 새 파일은 저장해 뒀다가 다음에 써요)
// - 표지·아이콘, 홈·불러오는 화면 글꼴(fonts/*.woff2): 저장해 둔 걸 바로 보여 주고 뒤에서 새로 받아 둬요
// - 공용 글씨체 조각(fonts/files/): 이름이 바뀌지 않는 파일이라 저장해 둔 걸 그대로 써요
// 자모자모(games/jamojamo, g/jamojamo)는 게임에 따로 있는 서비스 워커가 맡아요.
const CACHE = 'letsdev-v2';
const SHELL = ['/', '/play.html', '/games.js', '/home.js', '/share.js', '/icons/favicon.svg?v=2', '/manifest.webmanifest?v=2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('letsdev-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const put = (req, res) => {
  if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
  return res;
};

const TIMEOUT = 3000; // 이만큼 기다려도 안 오면 저장해 둔 걸 먼저 보여 줘요

async function networkFirst(req, e) {
  const net = fetch(req).then((res) => put(req, res));
  e.waitUntil(net.catch(() => {})); // 늦게 와도 끝까지 받아서 저장해 둬요
  const hit = () => caches.match(req, { ignoreSearch: req.mode === 'navigate' });
  let timer;
  const slow = new Promise((r) => { timer = setTimeout(r, TIMEOUT); }).then(hit).then((h) => h || net);
  try { return await Promise.race([net, slow]); }
  catch (err) {
    const hit2 = await hit();
    if (hit2) return hit2;
    if (req.mode === 'navigate') {
      const home = await caches.match('/');
      if (home) return home;
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>letsdev.games</title><p style="font:16px system-ui;padding:24px">인터넷에 연결되면 다시 열어 주세요.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    throw err;
  } finally { clearTimeout(timer); }
}

async function staleWhileRevalidate(req, e) {
  const hit = await caches.match(req);
  const fresh = fetch(req).then((res) => put(req, res)).catch(() => hit);
  if (hit) { e.waitUntil(fresh); return hit; }
  return fresh;
}

async function cacheFirst(req) {
  return (await caches.match(req)) || put(req, await fetch(req));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (p.startsWith('/_vercel/') || p === '/sw.js' || /^\/(games|g)\/jamojamo\//.test(p)) return;
  if (p.startsWith('/fonts/files/')) return e.respondWith(cacheFirst(req));
  if (/\.(?:jpg|png|webp|svg|ico|woff2)$/.test(p)) return e.respondWith(staleWhileRevalidate(req, e));
  e.respondWith(networkFirst(req, e));
});
