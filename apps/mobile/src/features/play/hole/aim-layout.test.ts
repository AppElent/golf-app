import type { LatLng } from "@fairway/core/geo";
import type { Projector } from "@fairway/core/hole-projection";
import {
	clampToArea,
	inArea,
	legLabelPosition,
	ringLeftBehind,
} from "./aim-layout";

const area = { width: 390, top: 110, bottom: 750 };
const label = { area, withClub: true, largeText: false };

describe("aim layout", () => {
	it("keeps the ring between the bars", () => {
		expect(clampToArea({ x: -20, y: 20 }, area)).toEqual({ x: 10, y: 110 });
		expect(clampToArea({ x: 500, y: 800 }, area)).toEqual({ x: 380, y: 750 });
		expect(clampToArea({ x: 200, y: 400 }, area)).toEqual({ x: 200, y: 400 });
		expect(inArea({ x: 200, y: 400 }, area)).toBe(true);
		expect(inArea({ x: 200, y: 40 }, area)).toBe(false);
	});

	it("sends a ring left off screen to the green, if that shows", () => {
		// One degree is one point: coordinates are screen positions here.
		const projector: Projector = {
			project: ({ lat, lng }) => ({ x: lng, y: lat }),
			unproject: ({ x, y }) => ({ lat: y, lng: x }),
			scale: 1,
		};
		const visible: LatLng = { lat: 400, lng: 200 };
		const other: LatLng = { lat: 300, lng: 100 };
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
		// Seen from y 400 to 750 of a leg that runs on to 1500.
		const { x, y } = legLabelPosition({
			...label,
			ring: { x: 200, y: 400 },
			end: { x: 200, y: 1500 },
		});
		expect(x).toBe(208);
		expect(y).toBe(562);
	});

	it("leaves room for the club, and more for large text", () => {
		const leg = { ring: { x: 370, y: 400 }, end: { x: 370, y: 600 } };
		expect(legLabelPosition({ ...label, ...leg }).x).toBe(270);
		expect(legLabelPosition({ ...label, ...leg, largeText: true }).x).toBe(240);
		expect(legLabelPosition({ ...label, ...leg, withClub: false }).x).toBe(320);
	});

	it("stands still when both ends share a spot", () => {
		const spot = { x: 200, y: 400 };
		expect(legLabelPosition({ ...label, ring: spot, end: spot })).toEqual({
			x: 208,
			y: 387,
		});
	});
});
