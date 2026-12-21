const cache = "krikbuzz-v2";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll([
          "/",
          "/app.js",
          "/style.css",
          "/icon.svg",
          "/stadium.svg",
          ...[400, 500, 600, 700, 800].map((w) => "/" + w + ".woff2"),
          ..."radio bell messages-square trophy target arrow-right map-pin sparkles mic send"
            .split(" ")
            .map((n) => "/" + n + ".svg"),
        ]),
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  if (
    e.request.method === "GET" &&
    !new URL(e.request.url).pathname.startsWith("/api/")
  )
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
