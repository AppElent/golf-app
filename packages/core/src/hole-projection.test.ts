import { describe, expect, it } from "vitest";
import type { LatLng } from "./geo";
import {
	buildProjector,
	measuredProjector,
	movedProjector,
} from "./hole-projection";

const tee: LatLng = { lat: 52.0, lng: 5.8 };
// ~300 m roughly north-east of the tee
const green: LatLng = { lat: 52.0023, lng: 5.8015 };
const opts = {
	tee,
	green,
	features: [[tee, green]],
	width: 300,
	height: 500,
	padding: 24,
};

describe("buildProjector", () => {
	it("places the green above the tee (axis vertical, green up)", () => {
		const proj = buildProjector(opts);
		const t = proj.project(tee);
		const g = proj.project(green);
		expect(g.y).toBeLessThan(t.y); // smaller screen-y = higher up
		expect(Math.abs(g.x - t.x)).toBeLessThan(1); // axis vertical → same x
	});

	it("fits all points inside the padded viewport", () => {
		const proj = buildProjector(opts);
		for (const p of [tee, green]) {
			const s = proj.project(p);
			expect(s.x).toBeGreaterThanOrEqual(opts.padding - 0.5);
			expect(s.x).toBeLessThanOrEqual(opts.width - opts.padding + 0.5);
			expect(s.y).toBeGreaterThanOrEqual(opts.padding - 0.5);
			expect(s.y).toBeLessThanOrEqual(opts.height - opts.padding + 0.5);
		}
	});

	it("project ∘ unproject is ~identity", () => {
		const proj = buildProjector(opts);
		const round = proj.unproject(proj.project(green));
		expect(round.lat).toBeCloseTo(green.lat, 5);
		expect(round.lng).toBeCloseTo(green.lng, 5);
	});

	it("frames only the features when the tee is left out", () => {
		const ring = [
			{ lat: green.lat + 0.0001, lng: green.lng },
			{ lat: green.lat - 0.0001, lng: green.lng + 0.0001 },
		];
		const wide = buildProjector({ ...opts, features: [ring] });
		const close = buildProjector({
			...opts,
			features: [ring],
			includeTee: false,
		});
		expect(close.scale).toBeGreaterThan(wide.scale * 5);
		const t = close.project(tee);
		expect(t.y).toBeGreaterThan(opts.height); // tee is off-screen below
	});
});

describe("measuredProjector", () => {
	it("recovers a map from where it draws two places", () => {
		const map = buildProjector(opts);
		const other: LatLng = { lat: 52.001, lng: 5.8 };
		const measured = measuredProjector(
			{ at: green, point: map.project(green) },
			{ at: other, point: map.project(other) },
		);
		const drawn = measured?.project(tee);
		expect(drawn?.x).toBeCloseTo(map.project(tee).x, 0);
		expect(drawn?.y).toBeCloseTo(map.project(tee).y, 0);
		expect(measured?.scale).toBeCloseTo(map.scale, 2);
	});
	it("is nothing for a map that draws both on one spot", () => {
		const point = { x: 1, y: 1 };
		expect(
			measuredProjector({ at: tee, point }, { at: green, point }),
		).toBeNull();
	});
});

describe("movedProjector", () => {
	it("scales around one point and carries it along", () => {
		const map = buildProjector(opts);
		const from = map.project(green);
		const to = { x: from.x + 10, y: from.y + 20 };
		const moved = movedProjector(map, { scale: 2, from, to });
		expect(moved.project(green)).toEqual(to);
		expect(moved.scale).toBeCloseTo(map.scale * 2);
		const back = moved.unproject(moved.project(tee));
		expect(back.lat).toBeCloseTo(tee.lat, 6);
		expect(back.lng).toBeCloseTo(tee.lng, 6);
	});
});
