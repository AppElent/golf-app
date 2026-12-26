import { describe, expect, it } from "vitest";
import {
	addressKey,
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
	it("reads the token from /r/<token> only, in any case", () => {
		expect(liveShareToken(`/r/${TOKEN}`)).toBe(TOKEN);
		expect(liveShareToken(`/r/${TOKEN}/`)).toBe(TOKEN);
		expect(liveShareToken(`/R/${TOKEN}`)).toBe(TOKEN);
		expect(liveShareToken("/r")).toBeNull();
		expect(liveShareToken("/rounds/abc")).toBeNull();
		expect(liveShareToken(`/r/${TOKEN}/more`)).toBeNull();
	});
});

describe("addressKey", () => {
	it("keys IPv4 by address and IPv6 by its /64", () => {
		expect(addressKey("203.0.113.7")).toBe("ip:203.0.113.7");
		expect(addressKey("2001:db8:85a3:0042:1000:8a2e:370:7334")).toBe(
			"ip6:2001:db8:85a3:42::/64",
		);
		expect(addressKey("2001:DB8:85A3:42::1")).toBe("ip6:2001:db8:85a3:42::/64");
		expect(addressKey("2001:db8::1")).toBe("ip6:2001:db8:0:0::/64");
		expect(addressKey("::1")).toBe("ip6:0:0:0:0::/64");
		expect(addressKey(null)).toBe("ip:unknown");
	});
});

describe("liveShareLimit", () => {
	it("lets a page load through within the limit", async () => {
		const env = { LIVE_SHARE_IP_LIMITER: limiter(2) };
		expect(await liveShareLimit(load(`/r/${TOKEN}`), env)).toBeNull();
		expect(env.LIVE_SHARE_IP_LIMITER.keys).toEqual(["ip:203.0.113.7"]);
	});

	it("answers 429 once an address is over its limit, in nl or en", async () => {
		const env: LiveShareLimits = { LIVE_SHARE_IP_LIMITER: limiter(2) };
		await liveShareLimit(load(`/r/${TOKEN}`), env);
		await liveShareLimit(load(`/r/${"cd".repeat(16)}`), env);
		const third = await liveShareLimit(load(`/R/${"ef".repeat(16)}`), env);
		expect(third?.status).toBe(429);
		expect(third?.headers.get("Retry-After")).toBe("60");
		expect(await third?.text()).toContain("Too many requests");
		const nl = await liveShareLimit(
			load(`/r/${TOKEN}`, undefined, {
				headers: { "Accept-Language": "nl-NL,nl;q=0.9" },
			}),
			env,
		);
		expect(await nl?.text()).toContain("Te veel verzoeken");
		// Another address still gets through.
		expect(
			await liveShareLimit(load(`/r/${TOKEN}`, "198.51.100.1"), env),
		).toBeNull();
	});

	it("prefers an explicit language choice on a busy board", async () => {
		const response = await liveShareLimit(
			load("/live/K7M4QP", undefined, {
				headers: { Cookie: "lang=nl", "Accept-Language": "en" },
			}),
			{ LIVE_BOARD_IP_LIMITER: limiter(0) },
		);
		expect(await response?.text()).toContain("Te veel verzoeken");
	});

	it("counts board loads across codes per address, apart from rounds and scoring", async () => {
		const env = {
			LIVE_BOARD_IP_LIMITER: limiter(1),
			LIVE_SHARE_IP_LIMITER: limiter(1),
		};
		expect(await liveShareLimit(load("/live/K7M4QP?open=web"), env)).toBeNull();
		const busy = await liveShareLimit(
			load("/LIVE/ABCD23/", undefined, { method: "HEAD" }),
			env,
		);
		expect(busy?.status).toBe(429);
		expect(busy?.headers.get("Retry-After")).toBe("60");
		expect(
			await liveShareLimit(load("/live/ABCD23", "198.51.100.1"), env),
		).toBeNull();
		for (const path of [
			"/live",
			"/live/",
			"/live/K7M4QP/score",
			`/r/${TOKEN}`,
		]) {
			expect(await liveShareLimit(load(path), env)).toBeNull();
		}
		expect(env.LIVE_BOARD_IP_LIMITER.keys).toHaveLength(3);
		expect(env.LIVE_SHARE_IP_LIMITER.keys).toHaveLength(1);
	});

	it("counts one IPv6 /64 as one visitor", async () => {
		const env: LiveShareLimits = { LIVE_SHARE_IP_LIMITER: limiter(1) };
		await liveShareLimit(load(`/r/${TOKEN}`, "2001:db8:1:2::a"), env);
		const res = await liveShareLimit(
			load(`/r/${TOKEN}`, "2001:db8:1:2::b"),
			env,
		);
		expect(res?.status).toBe(429);
	});

	it("leaves other paths, other methods and unbound environments alone", async () => {
		const env = { LIVE_SHARE_IP_LIMITER: limiter(0) };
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
