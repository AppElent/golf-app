import { describe, expect, it } from "vitest";
import {
	initials,
	isShareToken,
	liveShareUrl,
	playerLabels,
	shareTokenFromBytes,
} from "./live-share";

describe("share tokens", () => {
	it("are 128 bits as 32 hex characters", () => {
		const token = shareTokenFromBytes(
			Uint8Array.from({ length: 16 }, (_, i) => i * 17),
		);
		expect(token).toBe("00112233445566778899aabbccddeeff");
		expect(isShareToken(token)).toBe(true);
	});

	it("refuse fewer than 16 bytes", () => {
		expect(() => shareTokenFromBytes(new Uint8Array(15))).toThrow();
	});

	it("reject anything but 32 lowercase hex characters", () => {
		expect(isShareToken("")).toBe(false);
		expect(isShareToken("00112233445566778899AABBCCDDEEFF")).toBe(false);
		expect(isShareToken("00112233445566778899aabbccddeef")).toBe(false);
		expect(isShareToken("../../../etc/passwd0000000000000")).toBe(false);
	});

	it("make a link on the web host", () => {
		expect(liveShareUrl("ab".repeat(16))).toBe(
			`https://fairway.appelent.nl/r/${"ab".repeat(16)}`,
		);
		expect(liveShareUrl("ab".repeat(16), "http://localhost:3000/")).toBe(
			`http://localhost:3000/r/${"ab".repeat(16)}`,
		);
	});
});

describe("initials", () => {
	it("take the first and last word", () => {
		expect(initials("Eric de Jong")).toBe("EJ");
		expect(initials("  anne  ")).toBe("A");
		expect(initials("Özil van 't Hek")).toBe("ÖH");
		expect(initials("")).toBe("");
		expect(initials(" - ")).toBe("");
	});

	it("number players who share initials, and keep names when asked", () => {
		expect(playerLabels(["Eric Jansen", "Emma Jong", "Bo", ""], false)).toEqual(
			["EJ", "EJ 2", "B", ""],
		);
		expect(playerLabels([" Eric Jansen ", "Bo"], true)).toEqual([
			"Eric Jansen",
			"Bo",
		]);
	});
});
