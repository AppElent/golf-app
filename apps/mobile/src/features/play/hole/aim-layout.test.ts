import type { LatLng } from "@fairway/core/geo";
import type { Projector } from "@fairway/core/hole-projection";
import {
	clampToArea,
	inArea,
	legLabelPosition,
	ringLeftBehind,
	shiftIntoReach,
} from "./aim-layout";

const area = { width: 390, left: 88, top: 110, bottom: 750 };
// One degree is one point: coordinates are screen positions here.
const projector: Projector = {
	project: ({ lat, lng }) => ({ x: lng, y: lat }),
	unproject: ({ x, y }) => ({ lat: y, lng: x }),
	scale: 1,
};
const label = { area, withClub: true, largeText: false };

describe("aim layout", () => {
	it("keeps the whole ring beside the column and under the title", () => {
		expect(clampToArea({ x: -20, y: 20 }, area)).toEqual({ x: 126, y: 148 });
		expect(clampToArea({ x: 500, y: 800 }, area)).toEqual({ x: 380, y: 746 });
		expect(clampToArea({ x: 200, y: 400 }, area)).toEqual({ x: 200, y: 400 });
		expect(inArea({ x: 200, y: 400 }, area)).toBe(true);
		expect(inArea({ x: 200, y: 140 }, area)).toBe(false);
		expect(inArea({ x: 120, y: 400 }, area)).toBe(false);
	});

	it("lets it go to the edge where there is no column", () => {
		const open = { ...area, left: 0 };
		expect(clampToArea({ x: -20, y: 400 }, open)).toEqual({ x: 10, y: 400 });
	});

	it("says how far the map must move for a ring beyond its reach", () => {
		const shift = (lng: number, lat = 400) =>
			shiftIntoReach(projector, { lat, lng }, area);
		expect(shift(60)).toBe(66);
		expect(shift(400)).toBe(-20);
		expect(shift(200)).toBe(0);
		expect(shift(125.8)).toBe(0);
		// Up and down the ring stops instead.
		expect(shift(200, 20)).toBe(0);
	});

	it("sends a ring left off screen to the green, if that shows", () => {
		const visible: LatLng = { lat: 400, lng: 200 };
		const other: LatLng = { lat: 300, lng: 150 };
		const above: LatLng = { lat: 40, lng: 200 };
		const beside: LatLng = { lat: 400, lng: -60 };
		const left = (target: LatLng, green: LatLng) =>
			ringLeftBehind(projector, { target, green }, area);
		expect(left(above, visible)).toBe(true);
		expect(left(beside, visible)).toBe(true);
		expect(left(other, visible)).toBe(false);
		expect(left(other, above)).toBe(false);
		expect(left(above, beside)).toBe(false);
	});

	it("puts a label beside the middle of its leg", () => {
		expect(
			legLabelPosition({
				...label,
				ring: { x: 120, y: 420 },
				end: { x: 220, y: 720 },
			}),
		).toEqual({ x: 178, y: 557 });
	});

	it("clips the leg to the visible map when the player is off screen", () => {
		// Seen from y 400 to 746 of a leg that runs on to 1500.
		const { x, y } = legLabelPosition({
			...label,
			ring: { x: 200, y: 400 },
			end: { x: 200, y: 1500 },
		});
		expect(x).toBe(208);
		expect(y).toBe(560);
	});

	it("leaves room for the club, and more for large text", () => {
		const leg = { ring: { x: 370, y: 400 }, end: { x: 370, y: 600 } };
		expect(legLabelPosition({ ...label, ...leg }).x).toBe(270);
		expect(legLabelPosition({ ...label, ...leg, largeText: true }).x).toBe(240);
		expect(legLabelPosition({ ...label, ...leg, withClub: false }).x).toBe(320);
	});

	it("keeps a label off the column", () => {
		const leg = { ring: { x: 130, y: 400 }, end: { x: 20, y: 700 } };
		expect(legLabelPosition({ ...label, ...leg }).x).toBe(119);
		expect(
			legLabelPosition({ ...label, ...leg, ring: { x: 60, y: 400 } }).x,
		).toBe(96);
	});

	it("stands still when both ends share a spot", () => {
		const spot = { x: 200, y: 400 };
		expect(legLabelPosition({ ...label, ring: spot, end: spot })).toEqual({
			x: 208,
			y: 387,
		});
	});

	it("lifts a bottom label higher for its plays-like line, more with large text", () => {
		const bottom = (playsLine: boolean, largeText = false) =>
			legLabelPosition({
				...label,
				largeText,
				playsLine,
				ring: { x: 200, y: 749 },
				end: { x: 200, y: 749 },
			}).y;
		expect(bottom(false) - bottom(true)).toBe(16);
		expect(bottom(false, true) - bottom(true, true)).toBe(26);
	});
});
