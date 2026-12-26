import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
	it("opens Open the Fairway app without sign-in", () => {
		expect(isPublicPath("/")).toBe(true);
		expect(isPublicPath("//")).toBe(true);
	});

	it("opens live scoring and every page below it (APP-1731)", () => {
		expect(isPublicPath("/live")).toBe(true);
		expect(isPublicPath("/live/")).toBe(true);
		expect(isPublicPath("/live/K7M4QP")).toBe(true);
		expect(isPublicPath("/live/K7M4QP/score")).toBe(true);
		expect(isPublicPath("/lively")).toBe(false);
		expect(isPublicPath("/courses/live")).toBe(false);
	});

	it("opens a round's live link (APP-1249)", () => {
		expect(isPublicPath(`/r/${"ab".repeat(16)}`)).toBe(true);
		expect(isPublicPath("/rounds")).toBe(false);
		expect(isPublicPath("/rx/abc")).toBe(false);
	});

	it("keeps every other page behind sign-in", () => {
		expect(isPublicPath("/profile")).toBe(false);
		expect(isPublicPath("/courses")).toBe(false);
		expect(isPublicPath("/privacy")).toBe(false);
		expect(isPublicPath("/support")).toBe(false);
	});
});
