// EMIGuard Service Worker — caches app shell safely, NEVER caches Supabase API/auth calls.
const CACHE_NAME = "emiguard-shell-v2";
const SHELL_ASSETS = ["./", "./index.html", "./customer-web/index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Never intercept cross-origin or Supabase auth/REST/realtime requests
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    const isCustomerPortal = url.pathname.includes("/customer-web");
    const fallbackKey = isCustomerPortal ? "./customer-web/index.html" : "./index.html";
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(fallbackKey, copy));
          }
          return res;
        })
        .catch(() => caches.match(fallbackKey)),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok && res.type === "basic" && !url.pathname.includes("/rest/") && !url.pathname.includes("/auth/")) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
