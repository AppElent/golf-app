const CACHE = "fairway-v1";

self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	const url = new URL(request.url);
	// The MCP endpoint and its OAuth discovery are never cached or served offline.
	if (
		request.method !== "GET" ||
		url.origin !== self.location.origin ||
		url.pathname === "/mcp" ||
		url.pathname.startsWith("/.well-known/")
	) {
		return;
	}
	event.respondWith(
		(async () => {
			try {
				const response = await fetch(request);
				if (response && response.ok) {
					const cache = await caches.open(CACHE);
					cache.put(request, response.clone());
				}
				return response;
			} catch {
				const cached = await caches.match(request);
				if (cached) return cached;
				throw new Error("offline and not cached");
			}
		})(),
	);
});
