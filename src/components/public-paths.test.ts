import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
	it("opens Open the Fairway app without sign-in", () => {
		expect(isPublicPath("/")).toBe(true);
		expect(isPublicPath("//")).toBe(true);
	});

	it("keeps every other page behind sign-in", () => {
		expect(isPublicPath("/profile")).toBe(false);
		expect(isPublicPath("/courses")).toBe(false);
		expect(isPublicPath("/privacy")).toBe(false);
		expect(isPublicPath("/support")).toBe(false);
	});
});
