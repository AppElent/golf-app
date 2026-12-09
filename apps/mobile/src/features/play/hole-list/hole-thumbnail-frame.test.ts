import { THUMBNAIL, thumbnailFrame } from "./hole-thumbnail-frame";

const tee = { lat: 51.65, lng: 4.85 };

describe("thumbnailFrame", () => {
	it.each([
		["north", { lat: 51.653, lng: 4.85 }, 0],
		["east", { lat: 51.65, lng: 4.855 }, 90],
		["south", { lat: 51.647, lng: 4.85 }, 180],
	])("draws a hole that plays %s from the bottom up", (_, green, heading) => {
		const frame = thumbnailFrame(tee, green);
		if (!frame) throw new Error("no frame");
		expect(frame.heading).toBeCloseTo(heading, 0);
		const from = frame.projector.project(tee);
		const to = frame.projector.project(green);
		expect(from.x).toBeCloseTo(THUMBNAIL.width / 2, 0);
		expect(to.x).toBeCloseTo(THUMBNAIL.width / 2, 0);
		expect(to.y).toBeGreaterThan(0);
		expect(from.y).toBeGreaterThan(to.y);
		expect(from.y).toBeLessThan(THUMBNAIL.height);
	});

	it("has none when tee and green are one spot", () => {
		expect(thumbnailFrame(tee, tee)).toBeNull();
	});
});
