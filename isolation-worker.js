// Static hosts like GitHub Pages need the worker to add Z3's isolation headers.
if (typeof window === "undefined") {
  const scope = self.registration.scope;

  self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
  self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
  self.addEventListener("fetch", event => {
    if (!event.request.url.startsWith(scope)) return;

    event.respondWith((async () => {
      const response = await fetch(event.request);
      if (response.status === 0) return response;

      const headers = new Headers(response.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", "require-corp");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    })());
  });
} else if (!crossOriginIsolated && navigator.serviceWorker) {
  const serviceWorkers = navigator.serviceWorker;
  const reload = () => location.reload();
  serviceWorkers.addEventListener("controllerchange", reload, {once: true});
  serviceWorkers.register(document.currentScript.src).catch(error => {
    serviceWorkers.removeEventListener("controllerchange", reload);
    console.error("Could not set up cross-origin isolation:", error);
  });
}
