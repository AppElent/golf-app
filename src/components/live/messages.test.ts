import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { parseIndex } from "./LiveScore";
import {
	errorText,
	formatDay,
	formatIndex,
	liveText,
	localeFrom,
} from "./messages";

describe("localeFrom", () => {
	it("follows the first Dutch or English preference", () => {
		expect(localeFrom(["nl-NL", "en"])).toBe("nl");
		expect(localeFrom(["nl-BE"])).toBe("nl");
		expect(localeFrom(["de", "en-GB", "nl"])).toBe("en");
		expect(localeFrom(["fr"])).toBe("en");
		expect(localeFrom([])).toBe("en");
	});
});

describe("formatIndex and formatDay", () => {
	it("writes indexes and days the visitor's way", () => {
		expect(formatIndex(18.4, "nl")).toBe("18,4");
		expect(formatIndex(18.4, "en")).toBe("18.4");
		expect(formatIndex(-1.2, "en")).toBe("+1.2");
		expect(formatDay("2026-12-26", "en")).toBe("Sat 26 Dec");
		expect(formatDay("2026-12-26", "nl")).toMatch(/^za 26 dec/);
	});
});

describe("errorText", () => {
	it("turns a refusal's code into copy, anything else into the generic line", () => {
		const t = liveText("nl");
		expect(
			errorText(t, new ConvexError({ code: "full", message: "full" })),
		).toBe("Deze wedstrijd is vol.");
		expect(errorText(t, new ConvexError({ code: "other" }))).toBe(
			t.errors.unknown,
		);
		expect(errorText(t, new Error("network"))).toBe(t.errors.unknown);
	});

	it("gives a registration retry time in either language", () => {
		const busy = new ConvexError({ code: "busy" });
		expect(errorText(liveText("nl"), busy)).toContain("10 seconden");
		expect(errorText(liveText("en"), busy)).toContain("10 seconds");
	});

	it("has every English line in Dutch", () => {
		expect(Object.keys(liveText("nl")).sort()).toEqual(
			Object.keys(liveText("en")).sort(),
		);
	});
});

describe("parseIndex", () => {
	it("reads Dutch and English decimals, plus handicaps and empty", () => {
		expect(parseIndex("18,4")).toBe(18.4);
		expect(parseIndex(" 18.4 ")).toBe(18.4);
		expect(parseIndex("+1.2")).toBe(-1.2);
		expect(parseIndex("54")).toBe(54);
		expect(parseIndex("")).toBeUndefined();
		expect(parseIndex("55")).toBeNull();
		expect(parseIndex("abc")).toBeNull();
		expect(parseIndex("18.45")).toBeNull();
		expect(parseIndex("+11")).toBeNull();
	});
});
