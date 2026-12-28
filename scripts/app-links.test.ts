/**
 * Keeps the site files and the app's link config in step (app-links
 * standard, APP-124), and the literals in `apps/mobile/src/lib/app-links.ts`
 * equal to the values they copy.
 */
import fs from "node:fs";
import {
	CODE_ALPHABET,
	CODE_LENGTH,
	livePath,
	scoreLink,
} from "@fairway/core/competition";
import { liveShareUrl } from "@fairway/core/live-share";
import { FAIRWAY_WEB_URL } from "@fairway/core/web-app";
import { afterEach, describe, expect, it } from "vitest";
import appConfig from "../apps/mobile/app.config";
import {
	AASA_PATHS,
	APP_LINK_APP_IDS,
	APP_LINK_HOST,
	APP_LINK_SCHEMES,
	APP_LINKS,
	APPLE_TEAM_ID,
	appLinks,
	fairwayAasa,
	iosAssociatedDomains,
	WEB_BOARD_QUERY,
} from "../apps/mobile/src/lib/app-links";

const AASA = "public/.well-known/apple-app-site-association";
const HOST = APP_LINK_HOST;
const CODE = "K7M4QP";

/** Apple's component matching: `*` any run of characters, `?` exactly one. */
function aasaMatches(pattern: string, path: string): boolean {
	const re = pattern
		.split("")
		.map((ch) =>
			ch === "*" ? ".*" : ch === "?" ? "." : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
		)
		.join("");
	return new RegExp(`^${re}$`).test(path);
}

/**
 * Whether iOS hands `url` (path and query) to the app: the first component
 * whose path and query keys match decides, and an `exclude` one says no.
 */
function claimed(url: string, variant = 0): boolean {
	const [path, query = ""] = url.split("?");
	const values = new URLSearchParams(query);
	const detail = fairwayAasa().applinks.details[variant];
	if (!detail) throw new Error("Missing AASA variant");
	for (const component of detail.components) {
		const keys: Record<string, string> =
			"?" in component ? (component["?"] as Record<string, string>) : {};
		const queryMatches = Object.entries(keys).every(
			([key, pattern]) =>
				values.has(key) && aasaMatches(pattern, values.get(key) ?? ""),
		);
		if (aasaMatches(component["/"], path) && queryMatches) {
			return !("exclude" in component && component.exclude);
		}
	}
	return false;
}

describe("site files", () => {
	it("serves the config's apple-app-site-association", () => {
		expect(JSON.parse(fs.readFileSync(AASA, "utf8"))).toEqual(fairwayAasa());
	});

	it("serves it as application/json", () => {
		expect(fs.readFileSync("public/_headers", "utf8")).toMatch(
			/^\/\.well-known\/apple-app-site-association\n\s+Content-Type: application\/json$/m,
		);
	});

	it("lists Preview first, then Production, for links and logins", () => {
		const ids = [
			`${APPLE_TEAM_ID}.com.appelent.fairway.preview`,
			`${APPLE_TEAM_ID}.com.appelent.fairway`,
		];
		expect(APP_LINK_APP_IDS).toEqual(ids);
		const aasa = fairwayAasa();
		expect(aasa.applinks.details.map((d) => d.appIDs[0])).toEqual(ids);
		expect(aasa.webcredentials.apps).toEqual(ids);
	});
});

describe("claimed paths", () => {
	it("claims a competition's leaderboard, in either case and any query", () => {
		expect(claimed(livePath(CODE))).toBe(true);
		expect(claimed(livePath(CODE.toLowerCase()))).toBe(true);
		expect(claimed(`${livePath(CODE)}?utm=qr`)).toBe(true);
	});

	it("keeps a shared round in the browser even with Fairway installed", () => {
		const url = liveShareUrl("ab".repeat(16));
		const { pathname } = new URL(url);
		for (const index of APP_LINK_APP_IDS.keys()) {
			expect(claimed(pathname, index)).toBe(false);
		}
		expect(appLinks.routeFromUrl(url)).toBeNull();
		expect(appLinks.routeFromPathname(pathname)).toBeNull();
		expect(appLinks.systemPath(url)).toBe("/");
	});

	it("leaves the board the app opens in Safari to Safari", () => {
		const query = new URLSearchParams(WEB_BOARD_QUERY).toString();
		expect(claimed(`${livePath(CODE)}?${query}`)).toBe(false);
		expect(claimed(`${livePath(CODE)}?utm=qr&${query}`)).toBe(false);
	});

	it.each([
		"/live",
		"/live/",
		"/live/K7M4Q",
		"/live/K7M4QPX",
		`${livePath(CODE)}/`,
		`${livePath(CODE)}/score`,
		"/",
		"/courses",
	])("leaves %s to the browser", (path) => {
		expect(claimed(path)).toBe(false);
	});

	it("narrows only links that have an AASA path, to the code's length", () => {
		for (const pattern of Object.keys(AASA_PATHS)) {
			expect(APP_LINKS.map((link) => link.path)).toContain(pattern);
		}
		expect(AASA_PATHS["/live/*"]).toBe(`/live/${"?".repeat(CODE_LENGTH)}`);
	});
});

describe("copied values", () => {
	it("uses the web app's host", () => {
		expect(`https://${HOST}`).toBe(FAIRWAY_WEB_URL);
	});

	it("uses every variant's scheme from app.config.ts", () => {
		const config = fs.readFileSync("apps/mobile/app.config.ts", "utf8");
		const schemes = [...config.matchAll(/scheme: "([a-z-]+)"/g)].map((m) => m[1]);
		expect([...APP_LINK_SCHEMES].sort()).toEqual(schemes.sort());
		expect(config).toContain(`APPLE_TEAM_ID`);
	});

	it("accepts exactly the competition codes core makes", () => {
		const [live] = APP_LINKS;
		if (!("param" in live)) throw new Error("/live/* is a segment link");
		for (const ch of CODE_ALPHABET) {
			expect(live.param.test(ch.repeat(CODE_LENGTH))).toBe(true);
		}
		for (const ch of CODE_ALPHABET.toLowerCase()) {
			expect(live.param.test(ch.repeat(CODE_LENGTH))).toBe(true);
		}
		for (const ch of "01IOio") {
			expect(live.param.test(ch.repeat(CODE_LENGTH))).toBe(false);
		}
		expect(live.param.test(CODE.slice(1))).toBe(false);
		expect(live.param.test(`${CODE}2`)).toBe(false);
	});
});

describe("link routing", () => {
	it.each([
		`https://${HOST}/live/${CODE}`,
		`https://${HOST}/live/${CODE}?utm=qr`,
		`https://FAIRWAY.appelent.nl/live/${CODE}`,
		`fairway://live/${CODE}`,
		`fairway-preview:///live/${CODE}`,
		`/live/${CODE}`,
		// The web's `normalizeCode` takes a lowercase code; so does the app.
		`https://${HOST}/live/k7m4qp`,
	])("opens %s", (url) => {
		expect(appLinks.routeFromUrl(url)).toBe(`/live/${CODE}`);
		expect(appLinks.systemPath(url)).toBe(`/live/${CODE}`);
	});

	it.each([
		`https://${HOST}/live/K7M4Q0`,
		`https://${HOST}/live/`,
		`https://${HOST}/Live/${CODE}`,
		`https://evil.example/live/${CODE}`,
		// A scorer link that still reaches the app (an old cached AASA):
		// never a broken screen, and the key goes nowhere.
		scoreLink(FAIRWAY_WEB_URL, CODE, "0".repeat(32)),
		`https://${HOST}/courses`,
		"fairway://live//K7M4QP",
	])("sends %s home", (url) => {
		expect(appLinks.routeFromUrl(url)).toBeNull();
		expect(appLinks.systemPath(url)).toBe("/");
	});

	it("passes other app-scheme links through", () => {
		expect(appLinks.systemPath("fairway://sso-callback?code=1")).toBe(
			"fairway://sso-callback?code=1",
		);
		expect(appLinks.systemPath("/scorecard?roundId=abc")).toBe(
			"/scorecard?roundId=abc",
		);
	});

	it("adds associated domains only to the helper's claiming variants", () => {
		expect(iosAssociatedDomains(HOST, true)).toEqual({
			associatedDomains: [`applinks:${HOST}`, `webcredentials:${HOST}`],
		});
		expect(iosAssociatedDomains(HOST, false)).not.toHaveProperty(
			"associatedDomains",
		);
	});
});

describe("app config", () => {
	const variant = process.env.APP_VARIANT;
	afterEach(() => {
		if (variant === undefined) delete process.env.APP_VARIANT;
		else process.env.APP_VARIANT = variant;
	});
	const evaluate = (value: string | undefined) => {
		if (value === undefined) delete process.env.APP_VARIANT;
		else process.env.APP_VARIANT = value;
		return appConfig({ config: {} } as never);
	};

	it.each([
		["production", "com.appelent.fairway"],
		["preview", "com.appelent.fairway.preview"],
	])("%s claims the links the AASA lists for it", (value, bundle) => {
		const { ios } = evaluate(value);
		expect(ios?.appleTeamId).toBe(APPLE_TEAM_ID);
		expect(ios?.bundleIdentifier).toBe(bundle);
		expect(ios?.associatedDomains).toEqual([
			`applinks:${HOST}`,
			`webcredentials:${HOST}`,
		]);
		const ids = fairwayAasa().applinks.details.flatMap((d) => d.appIDs);
		expect(ids).toContain(`${APPLE_TEAM_ID}.${bundle}`);
	});

	it.each([["development"], [undefined]])(
		"%s claims nothing",
		(value) => {
			const { ios } = evaluate(value);
			expect(ios?.bundleIdentifier).toBe("com.appelent.fairway.dev");
			expect(ios).not.toHaveProperty("associatedDomains");
		},
	);
});

it("claims invitation links separately from spectators and keeps them through sign-in",()=>{
 const path="/join/"+"a".repeat(32);
 expect(claimed(path)).toBe(true);
 expect(appLinks.systemPath("https://"+HOST+path)).toBe(path);
 expect(appLinks.systemPath("fairway:/"+path)).toBe(path);
 expect(appLinks.routeFromPathname(path)).toBe(path);
 expect(appLinks.systemPath("https://"+HOST+path+"0")).toBe("/");
});
