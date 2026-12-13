// Keeps Sayso working with the internet off, once it has been opened online.
// The build (web/vite.config.mts) stamps CACHE with a fingerprint of the files.
const CACHE = "sayso-dev";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["./", "./manifest.json"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// Every picture and script, fetched in the background a few at a time.
// Eight at once is deliberate: the host limits how fast one visitor may ask,
// and answers 429 to bursts. A file that fails is fetched the next time the
// page opens.
const BATCH = 8;
async function fill() {
  try {
    const cache = await caches.open(CACHE);
    const files = await (await fetch("./precache.json", { cache: "no-store" })).json();
    for (let i = 0; i < files.length; i += BATCH)
      await Promise.all(
        files.slice(i, i + BATCH).map(async (file) => {
          if (await cache.match(file)) return;
          const response = await fetch(file);
          if (response.ok) await cache.put(file, response);
        }),
      ).catch(() => {});
  } catch {
    // Offline or interrupted: the page asks again next time it opens.
  }
}
self.addEventListener("message", (event) => {
  if (event.data === "fill") event.waitUntil(fill());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok) void cache.put(request, response.clone());
      return response;
    })(),
  );
});
