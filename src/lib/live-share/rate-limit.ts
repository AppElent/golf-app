/**
 * Page limits for rounds and competitions (APP-1249, APP-2140), at the Worker edge: the
 * only place that sees the visitor's address. Convex serves the page's data
 * over its own socket, where a query can neither see the address nor write a
 * counter, so the 128-bit token is what keeps a round private and this
 * limit keeps page loads of `/r/<token>` from being hammered per address
 * (docs/contracts/app-shell-and-access.md). There is no per-token limit: a
 * known token already reads the round, so it would only let someone with
 * many addresses lock the real viewers out.
 *
 * The binding is Cloudflare Workers Rate Limiting (`ratelimits` in
 * wrangler.jsonc). Without it (local dev, tests) nothing is limited.
 */

/** A Workers Rate Limiting binding. */
export interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type LiveShareLimits = {
	/** Page loads per visitor address. */
	LIVE_SHARE_IP_LIMITER?: RateLimiter;
	/** Competition boards have larger crowds sharing a clubhouse network. */
	LIVE_BOARD_IP_LIMITER?: RateLimiter;
};

/** The token in `/r/<token>`, or null for any other path. */
export function liveShareToken(pathname: string): string | null {
	// Case-insensitive like the router, so /R/<token> is limited too.
	const match = /^\/r\/([^/]+)\/?$/i.exec(pathname);
	return match ? match[1] : null;
}

/**
 * The limiter key for a visitor: the IPv4 address, or an IPv6 address's /64
 * (one subscriber usually holds a whole /64).
 */
export function addressKey(address: string | null): string {
	if (!address) return "ip:unknown";
	if (!address.includes(":")) return `ip:${address}`;
	const [head, tail = ""] = address.toLowerCase().split("::");
	const left = head ? head.split(":") : [];
	const right = tail ? tail.split(":") : [];
	const groups = address.includes("::")
		? [
				...left,
				...Array(Math.max(0, 8 - left.length - right.length)).fill("0"),
				...right,
			]
		: left;
	return `ip6:${groups
		.slice(0, 4)
		.map((group) => group.replace(/^0+(?=.)/, "") || "0")
		.join(":")}::/64`;
}

const TOO_MANY = {
	en: {
		title: "Too many requests",
		body: "Too many live pages opened from this network. Wait a minute and reload the page.",
	},
	nl: {
		title: "Te veel verzoeken",
		body: "Er zijn te veel livepagina’s geopend vanaf dit netwerk. Wacht een minuut en laad de pagina opnieuw.",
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
 * A 429 page when a live page load is over its address's limit; null to
 * let it through (other paths, or within the limit).
 */
export async function liveShareLimit(
	request: Request,
	env: LiveShareLimits,
): Promise<Response | null> {
	if (request.method !== "GET" && request.method !== "HEAD") return null;
	const { pathname } = new URL(request.url);
	// Leave scorer cards and live socket updates out of the page budget.
	const limiter = /^\/live\/[^/]+\/?$/i.test(pathname)
		? env.LIVE_BOARD_IP_LIMITER
		: liveShareToken(pathname) !== null
			? env.LIVE_SHARE_IP_LIMITER
			: undefined;
	const outcome = await limiter?.limit({
		key: addressKey(request.headers.get("CF-Connecting-IP")),
	});
	return outcome?.success === false ? tooMany(request) : null;
}
