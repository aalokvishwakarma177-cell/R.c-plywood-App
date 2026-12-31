const CACHE_NAME = "rc-plywood-shell-v34";
const SHELL_ASSETS = [
  "/",
  "/manifest.json",
  "/vendor/react.production.min.js",
  "/vendor/react-dom.production.min.js",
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

  // HTML navigations: INSTANT cache-first (stale-while-revalidate) so app opens in <20ms!
  // Updates silently in the background and notifies the page when a newer build arrives.
  const isHtml = req.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html";
  if (isHtml) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match("/") || await cache.match(req);
        const bgFetch = (async () => {
          try {
            const oldEtag = cached ? (cached.headers.get("ETag") || "") : "";
            const res = await fetch("/", { cache: "no-cache" });
            if (res && res.status === 200 && res.type === "basic") {
              const newEtag = res.headers.get("ETag") || "";
              await cache.put("/", res.clone());
              if (cached && newEtag && oldEtag && newEtag !== oldEtag) {
                const clients = await self.clients.matchAll({ type: "window" });
                clients.forEach((c) => c.postMessage({ type: "RC_UPDATE_READY" }));
              }
            }
            return res;
          } catch {
            return null;
          }
        })();
        if (cached) {
          event.waitUntil(bgFetch);
          return cached;
        }
        const net = await bgFetch;
        if (net) return net;
        return new Response("Offline — please check your internet connection.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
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
