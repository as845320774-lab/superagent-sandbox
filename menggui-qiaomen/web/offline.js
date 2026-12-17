// 整套页面在安装阶段原子缓存。保留旧 worker 直至其所有对局窗口退出。
const prefix = 'menggui-qiaomen-ui-'
const cacheName = prefix + '__HASH__'
const shell = ['/', '/index.html', '/app.css', '/app.js']
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(shell.map((path) => new Request(path, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => k.startsWith(prefix) && k !== cacheName).map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const { origin, pathname } = new URL(e.request.url)
  if (e.request.method !== 'GET' || origin !== location.origin || !shell.includes(pathname)) return
  e.respondWith(caches.open(cacheName).then(async (c) => (await c.match(pathname)) || fetch(e.request)))
})
