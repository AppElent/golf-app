/**
 * Rate limits for a round's live link (APP-1249), at the Worker edge: the
 * only place that sees the visitor's address. Convex serves the page's data
 * over its own socket, where a query can neither see the address nor write a
 * counter, so the 128-bit token is what keeps a round private and these
 * limits keep page loads of `/r/<token>` from being hammered, per address
 * and per token (docs/contracts/app-shell-and-access.md).
 *
 * The bindings are Cloudflare Workers Rate Limiting (`ratelimits` in
 * wrangler.jsonc). Without them (local dev, tests) nothing is limited.
 */

/** A Workers Rate Limiting binding. */
export interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type LiveShareLimits = {
	/** Page loads per visitor address. */
	LIVE_SHARE_IP_LIMITER?: RateLimiter;
	/** Page loads per token, from every address together. */
	LIVE_SHARE_TOKEN_LIMITER?: RateLimiter;
};

/** The token in `/r/<token>`, or null for any other path. */
export function liveShareToken(pathname: string): string | null {
	const match = /^\/r\/([^/]+)\/?$/.exec(pathname);
	return match ? match[1] : null;
}

const TOO_MANY = {
	en: {
		title: "Too many requests",
		body: "This live round was opened too often. Wait a minute and reload the page.",
	},
	nl: {
		title: "Te veel verzoeken",
		body: "Deze live ronde is te vaak geopend. Wacht een minuut en laad de pagina opnieuw.",
	},
};

function tooMany(request: Request): Response {
	const nl = /^nl\b/i.test(
		(request.headers.get("Accept-Language") ?? "").trim(),
	);
	const text = nl ? TOO_MANY.nl : TOO_MANY.en;
	const html = `<!doctype html><html lang="${nl ? "nl" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${text.title} · Fairway</title><body style="font-family:system-ui,sans-serif;max-width:430px;margin:4rem auto;padding:0 1.25rem;text-align:center"><h1>${text.title}</h1><p>${text.body}</p></body></html>`;
	return new Response(html, {
		status: 429,
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Retry-After": "60",
			"Cache-Control": "no-store",
		},
	});
}

/**
 * A 429 page when a `/r/<token>` load is over either limit; null to let it
 * through (other paths, or within the limits).
 */
export async function liveShareLimit(
	request: Request,
	env: LiveShareLimits,
): Promise<Response | null> {
	if (request.method !== "GET" && request.method !== "HEAD") return null;
	const token = liveShareToken(new URL(request.url).pathname);
	if (token === null) return null;
	const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
	const [byAddress, byToken] = await Promise.all([
		env.LIVE_SHARE_IP_LIMITER?.limit({ key: `ip:${address}` }),
		// Bounded, so a long made-up path cannot grow the key.
		env.LIVE_SHARE_TOKEN_LIMITER?.limit({ key: `r:${token.slice(0, 64)}` }),
	]);
	if (byAddress?.success === false || byToken?.success === false) {
		return tooMany(request);
	}
	return null;
}
