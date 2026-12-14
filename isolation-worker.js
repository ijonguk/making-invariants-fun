// Retire the isolation worker installed by older versions of the game.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.registration.unregister()));
