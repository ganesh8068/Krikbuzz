const cache = "krikbuzz-build-id";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll([
          /* assets */ "/",
          "/app.js",
          "/icon.svg",
          "/stadium.svg",
          "/manifest.webmanifest",
        ]),
      ),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("krikbuzz-") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method === "GET" &&
    url.origin === location.origin &&
    !url.pathname.startsWith("/api/")
  )
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
