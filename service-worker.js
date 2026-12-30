const CACHE_NAME = "rc-plywood-shell-v32";
const SHELL_ASSETS = [
  "/",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept assetlinks or cross-origin Firebase/Auth/OAuth API traffic
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/.well-known/") || url.pathname === "/healthz") return;

  // HTML navigations: network-first (4s fallback to cache) so users ALWAYS get fresh fixes
  const isHtml = req.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html";
  if (isHtml) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match("/") || await cache.match(req);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
          const res = await fetch(req, { signal: controller.signal, cache: "no-cache" });
          clearTimeout(timer);
          if (res && res.status === 200 && res.type === "basic") {
            cache.put("/", res.clone()).catch(() => {});
          }
          return res;
        } catch {
          clearTimeout(timer);
          if (cached) return cached;
          return new Response("Offline — please check your internet connection.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
        }
      })
    );
    return;
  }

  // Static assets (icons, manifest): stale-while-revalidate; never return HTML for non-HTML misses
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const networkPromise = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }
      const net = await networkPromise;
      return net || new Response("", { status: 503, statusText: "Offline" });
    })
  );
});
