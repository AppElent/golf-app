import { describe, expect, it } from "vitest";
import {
	checkMissingClub,
	convexSiteUrl,
	inNetherlands,
	missingCourseMessage,
	sniffImageType,
} from "./course-suggestion";
import { toBase64 } from "./data-export";

describe("missing-course checks", () => {
	it("trims the club and refuses empty or over 80 characters", () => {
		expect(checkMissingClub("  GC De Haar ")).toEqual({ club: "GC De Haar" });
		expect(checkMissingClub("   ")).toEqual({ error: "suggestionClub" });
		expect(checkMissingClub("x".repeat(80))).toEqual({ club: "x".repeat(80) });
		expect(checkMissingClub("x".repeat(81))).toEqual({
			error: "suggestionClub",
		});
	});

	it("accepts a pin in the Netherlands only", () => {
		expect(inNetherlands({ lat: 51.63, lng: 4.87 })).toBe(true); // Breda
		expect(inNetherlands({ lat: 53.45, lng: 6.83 })).toBe(true); // Groningen coast
		expect(inNetherlands({ lat: 48.85, lng: 2.35 })).toBe(false); // Paris
		expect(inNetherlands({ lat: Number.NaN, lng: 5 })).toBe(false);
	});

	it("writes a message that reads on its own", () => {
		expect(missingCourseMessage("GC A", { lat: 52.1, lng: 5.123456 })).toBe(
			"Missing course: GC A (52.10000, 5.12346)",
		);
	});

	it("knows JPEG and PNG by their first bytes", () => {
		expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]))).toBe(
			"image/jpeg",
		);
		expect(
			sniffImageType(
				new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
			),
		).toBe("image/png");
		expect(sniffImageType(new TextEncoder().encode("GIF89a"))).toBeNull();
		expect(sniffImageType(new Uint8Array())).toBeNull();
	});
});

describe("convexSiteUrl", () => {
	it("maps a cloud deployment and a local backend to their HTTP actions host", () => {
		expect(convexSiteUrl("https://happy-otter-1.convex.cloud")).toBe(
			"https://happy-otter-1.convex.site",
		);
		expect(convexSiteUrl("http://127.0.0.1:3210")).toBe(
			"http://127.0.0.1:3211",
		);
	});
});

describe("toBase64", () => {
	it("matches standard base64 for every padding length", () => {
		for (const text of ["", "f", "fo", "foo", "foob", "fooba", "foobar"]) {
			expect(toBase64(new TextEncoder().encode(text))).toBe(btoa(text));
		}
		const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
		expect(toBase64(bytes)).toBe(btoa(String.fromCharCode(...bytes)));
	});
});
