import { describe, expect, it } from "vitest";
import {
	type LiveShareLimits,
	liveShareLimit,
	liveShareToken,
	type RateLimiter,
} from "./rate-limit";

const TOKEN = "ab".repeat(16);

/** A fixed-window limiter like the Workers binding, per key. */
function limiter(limit: number): RateLimiter & { keys: string[] } {
	const counts = new Map<string, number>();
	const keys: string[] = [];
	return {
		keys,
		async limit({ key }) {
			keys.push(key);
			const n = (counts.get(key) ?? 0) + 1;
			counts.set(key, n);
			return { success: n <= limit };
		},
	};
}

const load = (path: string, ip = "203.0.113.7", init: RequestInit = {}) =>
	new Request(`https://fairway.appelent.nl${path}`, {
		...init,
		headers: { "CF-Connecting-IP": ip, ...(init.headers ?? {}) },
	});

describe("liveShareToken", () => {
	it("reads the token from /r/<token> only", () => {
		expect(liveShareToken(`/r/${TOKEN}`)).toBe(TOKEN);
		expect(liveShareToken(`/r/${TOKEN}/`)).toBe(TOKEN);
		expect(liveShareToken("/r")).toBeNull();
		expect(liveShareToken("/rounds/abc")).toBeNull();
		expect(liveShareToken(`/r/${TOKEN}/more`)).toBeNull();
	});
});

describe("liveShareLimit", () => {
	it("lets a page load through within both limits", async () => {
		const env = {
			LIVE_SHARE_IP_LIMITER: limiter(2),
			LIVE_SHARE_TOKEN_LIMITER: limiter(5),
		};
		expect(await liveShareLimit(load(`/r/${TOKEN}`), env)).toBeNull();
		expect(env.LIVE_SHARE_IP_LIMITER.keys).toEqual(["ip:203.0.113.7"]);
		expect(env.LIVE_SHARE_TOKEN_LIMITER.keys).toEqual([`r:${TOKEN}`]);
	});

	it("answers 429 once an address is over its limit", async () => {
		const env: LiveShareLimits = {
			LIVE_SHARE_IP_LIMITER: limiter(2),
			LIVE_SHARE_TOKEN_LIMITER: limiter(100),
		};
		await liveShareLimit(load(`/r/${TOKEN}`), env);
		await liveShareLimit(load(`/r/${"cd".repeat(16)}`), env);
		const third = await liveShareLimit(load(`/r/${"ef".repeat(16)}`), env);
		expect(third?.status).toBe(429);
		expect(third?.headers.get("Retry-After")).toBe("60");
		// Another address still gets through.
		expect(
			await liveShareLimit(load(`/r/${TOKEN}`, "198.51.100.1"), env),
		).toBeNull();
	});

	it("answers 429 once a token is over its limit, from any address", async () => {
		const env: LiveShareLimits = {
			LIVE_SHARE_IP_LIMITER: limiter(100),
			LIVE_SHARE_TOKEN_LIMITER: limiter(2),
		};
		await liveShareLimit(load(`/r/${TOKEN}`, "198.51.100.1"), env);
		await liveShareLimit(load(`/r/${TOKEN}`, "198.51.100.2"), env);
		const res = await liveShareLimit(load(`/r/${TOKEN}`, "198.51.100.3"), env);
		expect(res?.status).toBe(429);
		expect(await res?.text()).toContain("Too many requests");
		const nl = await liveShareLimit(
			load(`/r/${TOKEN}`, "198.51.100.4", {
				headers: { "Accept-Language": "nl-NL,nl;q=0.9" },
			}),
			env,
		);
		expect(await nl?.text()).toContain("Te veel verzoeken");
	});

	it("leaves other paths, other methods and unbound environments alone", async () => {
		const env = {
			LIVE_SHARE_IP_LIMITER: limiter(0),
			LIVE_SHARE_TOKEN_LIMITER: limiter(0),
		};
		expect(await liveShareLimit(load("/live/K7M4QP"), env)).toBeNull();
		expect(
			await liveShareLimit(
				load(`/r/${TOKEN}`, undefined, { method: "POST" }),
				env,
			),
		).toBeNull();
		expect(await liveShareLimit(load(`/r/${TOKEN}`), {})).toBeNull();
	});
});
