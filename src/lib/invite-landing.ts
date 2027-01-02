/** Browser fallback for phones without universal links. No third-party requests or session data. */
export function inviteLanding(request: Request) {
	const match = /^\/join\/([a-f0-9]{32})\/?$/.exec(
		new URL(request.url).pathname,
	);
	if (!match) return null;
	const nl = request.headers.get("Accept-Language")?.startsWith("nl");
	return new Response(
		`<!doctype html><html lang="${nl ? "nl" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fairway</title><style>body{margin:12vh auto;max-width:28rem;padding:1.5rem;font:18px/1.5 system-ui;background:#f3f4ef;color:#16241c}a{display:block;text-align:center;padding:1rem;background:#1a7348;color:white;border-radius:1rem;text-decoration:none}@media(prefers-color-scheme:dark){body{background:#08130d;color:#f1f5f0}}</style><main><h1>${nl ? "Meespelen" : "Join a round"}</h1><p>${nl ? "Open de uitnodiging op je telefoon en log in bij Fairway. Installeer eerst de app als je die nog niet hebt." : "Open this invitation on your phone and sign in to Fairway. Install the app first if needed."}</p><a href="fairway://join/${match[1]}">${nl ? "Open in Fairway" : "Open Fairway"}</a></main></html>`,
		{
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"Referrer-Policy": "no-referrer",
				"X-Robots-Tag": "noindex",
				"Content-Security-Policy":
					"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
			},
		},
	);
}
