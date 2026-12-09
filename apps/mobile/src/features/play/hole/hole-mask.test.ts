import {
	haversineMeters,
	localToLatLng,
	locateOnPolyline,
} from "@fairway/core/geo";
import { holeMask, layerColor } from "./hole-mask";

const green = { lat: 52, lng: 5.9 };
const at = (x: number, y: number) => localToLatLng(green, { x, y });
// A dogleg: 200 m south of the green it turns, the tee lies to the south-east.
const line = [at(120, -330), at(-60, -200), at(0, 0)];

describe("holeMask", () => {
	it("needs a hole line", () => {
		expect(holeMask(undefined, green)).toBeNull();
		expect(holeMask([green], green)).toBeNull();
	});

	it("keeps a corridor along the line and a disc around the green clear", () => {
		const mask = holeMask(line, green);
		if (!mask) throw new Error("no mask");
		expect(mask.clear).toHaveLength(6);
		for (const ring of mask.clear) expect(ring.length).toBeGreaterThan(50);
		const widest = mask.clear[5];
		for (const p of widest) {
			const clearance = Math.min(
				locateOnPolyline(p, line).offset - 48,
				haversineMeters(p, green) - 51,
			);
			expect(clearance).toBeGreaterThan(9);
			expect(clearance).toBeLessThan(13);
		}
	});

	it("closes each edge: no step is longer than a grid cell's diagonal", () => {
		for (const ring of holeMask(line, green)?.clear ?? []) {
			ring.forEach((p, i) => {
				expect(haversineMeters(p, ring[(i + 1) % ring.length])).toBeLessThan(
					12,
				);
			});
		}
	});

	it("splits the mask's colour over its layers", () => {
		const color = layerColor("rgba(1, 2, 3, 0.66)", 6);
		expect(color).toMatch(/^rgba\(1, 2, 3, /);
		const alpha = Number(color.match(/[\d.]+/g)?.[3]);
		expect(1 - (1 - alpha) ** 6).toBeCloseTo(0.66, 3);
	});
});
