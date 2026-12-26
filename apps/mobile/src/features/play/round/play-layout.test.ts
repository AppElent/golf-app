/**
 * The approved rules of `designs/play/hole-view_final.md`, on every hole of the
 * catalog from every tee: what the hole view opens with is never covered.
 */
import { DEFAULT_BAG } from "@fairway/core/club-suggest";
import { interpolate } from "@fairway/core/geo";
import type { Point, Projector } from "@fairway/core/hole-projection";
import { holeAnchors, lineOfPlay, railTargets } from "@fairway/core/hole-view";
import { CATALOG } from "../../../../../../convex/catalog";
import { geometryFor } from "../../../../../../convex/catalog/geometry.files";
import { aimArea, clampToArea, RING_RADIUS } from "../hole/aim-layout";
import { framingProjector, holeCamera, mapMiddle } from "../hole/hole-camera";
import { hudLayout, playLayout, resetSpot } from "../hud/hud-layout";
import { defaultTarget } from "./play-model";
import { railLayout } from "./rail-layout";

const PHONE = { width: 390, height: 844, top: 47, bottom: 34 };
const SE = { width: 375, height: 667, top: 20, bottom: 0 };
const FLAG_RADIUS = 7;

const holes = CATALOG.flatMap((course) =>
	geometryFor(course).flatMap((geometry) =>
		[...new Set(course.tees.map((tee) => tee.marker))].map((marker) => {
			const anchors = holeAnchors(geometry, marker);
			if (!anchors)
				throw new Error(`no anchors: ${course.key} ${geometry.ref}`);
			const { tee, green } = anchors;
			const homeFrom = (from: typeof tee) =>
				defaultTarget(from, green, DEFAULT_BAG, geometry.holeLine);
			return {
				name: `${course.key} ${geometry.ref} ${marker}`,
				geometry,
				anchors,
				homeFrom,
				home: homeFrom(tee),
			};
		}),
	),
);
type Hole = (typeof holes)[number];

const screens = [
	{ name: "390 × 844", phone: PHONE },
	{ name: "iPhone SE", phone: SE },
].flatMap(({ name, phone }) =>
	[false, true].flatMap((largeText) =>
		[false, true].map((simulated) => ({
			name: `${name}${largeText ? ", large text" : ""}${simulated ? ", simulation" : ""}`,
			phone,
			largeText,
			simulated,
			layout: playLayout(phone, { largeText, simulated, greenView: false }),
		})),
	),
);
type Screen = (typeof screens)[number];

function projectorOf(
	{ geometry, anchors, home }: Hole,
	{ phone, layout }: Screen,
): Projector {
	const projector = framingProjector(
		holeCamera({
			from: anchors.tee,
			green: anchors.green,
			width: phone.width,
			height: phone.height,
			insets: layout.frame,
			greenView: false,
			content: {
				greenRing: anchors.greenRing,
				holeLine: geometry.holeLine,
				home,
			},
		}),
		mapMiddle(phone, layout.frame),
	);
	if (!projector) throw new Error("not a map");
	return projector;
}

/** From `p` to the line from `a` to `b`. */
function toLine(p: Point, a: Point, b: Point): number {
	const steps = Array.from({ length: 201 }, (_, i) => i / 200);
	return Math.min(
		...steps.map((t) =>
			Math.hypot(p.x - a.x - (b.x - a.x) * t, p.y - a.y - (b.y - a.y) * t),
		),
	);
}

function coveredBy(hole: Hole, screen: Screen): string[] {
	const { phone, layout } = screen;
	const at = projectorOf(hole, screen).project;
	const { tee, green, greenRing } = hole.anchors;
	const reset = resetSpot(phone, layout.frame);
	const things = [
		...(greenRing ?? [green]).map((p) => ({ ...at(p), r: 0 })),
		{ ...at(green), r: FLAG_RADIUS },
		{ ...at(hole.home), r: RING_RADIUS },
	];
	const bar = phone.height - layout.cover.bottom + hudLayout.gap;
	const line = Math.min(
		toLine(reset, at(tee), at(hole.home)),
		toLine(reset, at(hole.home), at(green)),
	);
	const found = {
		column: things.some((t) => t.x - t.r < layout.cover.left),
		title: things.some((t) => t.y - t.r < layout.cover.top),
		reset: things.some(
			(t) => Math.hypot(t.x - reset.x, t.y - reset.y) < t.r + reset.radius,
		),
		edge: things.some((t) => t.x + t.r > phone.width || t.y + t.r > bar),
		"line under reset": line - reset.radius < hudLayout.gap - 0.1,
	};
	return Object.entries(found).flatMap(([what, yes]) =>
		yes ? [`${hole.name}: ${what}`] : [],
	);
}

const withReminders = screens.map((screen) => ({
	...screen,
	name: `${screen.name}, reminder`,
	layout: playLayout(screen.phone, {
		largeText: screen.largeText,
		simulated: screen.simulated,
		greenView: false,
		reminder: true,
	}),
}));

describe.each([...screens, ...withReminders])(
	"the hole view on $name",
	(screen) => {
		it("opens with the green, flag, ring and line uncovered", () => {
			expect(holes).toHaveLength(216);
			expect(holes.flatMap((hole) => coveredBy(hole, screen))).toEqual([]);
		});

		it("keeps the ring's start in reach all along the hole", () => {
			const area = aimArea(screen.phone, screen.layout.cover);
			const out = holes.filter((hole) => {
				const { project } = projectorOf(hole, screen);
				const line = lineOfPlay(
					hole.anchors.tee,
					hole.anchors.green,
					hole.geometry.holeLine,
				);
				return line.slice(1).some((to, i) =>
					Array.from({ length: 10 }, (_, k) =>
						project(hole.homeFrom(interpolate(line[i], to, k / 10))),
					).some((ring) => {
						const clamped = clampToArea(ring, area);
						return Math.hypot(clamped.x - ring.x, clamped.y - ring.y) > 0.5;
					}),
				);
			});
			expect(out.map(({ name }) => name)).toEqual([]);
		});
	},
);

describe("the column", () => {
	const count = ({ phone, layout }: Screen) => {
		const steps = { normal: 0, compact: 0, merged: 0, tight: 0, scrolls: 0 };
		for (const { anchors, geometry } of holes) {
			const targets = railTargets(anchors.tee, anchors, geometry);
			const room = phone.height - layout.rail.top - layout.rail.bottom;
			const { rows, form, scrolls } = railLayout(targets, room, 1);
			if (scrolls) steps.scrolls++;
			else if (form.row === 51) steps.normal++;
			else if (form.row === 36) steps.tight++;
			else if (rows.length < targets.length) steps.merged++;
			else steps.compact++;
		}
		return Object.values(steps);
	};

	// The table in the design's companion.
	it.each([
		["390 × 844", [172, 37, 5, 2, 0]],
		["390 × 844, simulation", [101, 91, 7, 15, 2]],
		["iPhone SE", [101, 91, 7, 15, 2]],
		["iPhone SE, simulation", [65, 36, 11, 74, 30]],
	])("fits every distance on %s as designed", (name, steps) => {
		const screen = screens.find((s) => s.name === name);
		expect(screen && count(screen)).toEqual(steps);
	});
});

describe("playLayout", () => {
	const of = (options: Partial<Parameters<typeof playLayout>[1]>) =>
		playLayout(PHONE, {
			largeText: false,
			simulated: false,
			greenView: false,
			...options,
		});

	it.each([false, true])(
		"keeps the reminder clear of the map and preserves the distance column (green view %s)",
		(greenView) => {
			const layout = of({ greenView, reminder: true });
			expect(layout.rail).toEqual(of({ greenView }).rail);
			expect(layout.reminderTop).toBeGreaterThanOrEqual(
				layout.top + hudLayout.titleWithNotice,
			);
			expect(layout.frame.top).toBeGreaterThan(
				layout.reminderTop + hudLayout.reminderHeight,
			);
		},
	);

	it("frames the green view over the full width", () => {
		const { frame, cover } = of({ greenView: true });
		expect(frame).toEqual({ top: 107, bottom: 90, left: 0, right: 0 });
		// Below the tall title all the same: a notice may come.
		expect(cover).toEqual({ top: 123, bottom: 90, left: 0 });
	});

	it("gives larger text a wider column", () => {
		expect(of({}).frame).toEqual({ top: 131, bottom: 90, left: 96, right: 8 });
		expect(of({ largeText: true }).frame).toMatchObject({
			top: 141,
			left: 116,
		});
	});

	it.each(screens)(
		"keeps the map credit under the bar on $name",
		({ layout }) => {
			expect(layout.creditBottom).toBeGreaterThanOrEqual(0);
			expect(layout.creditBottom + hudLayout.credit).toBeLessThanOrEqual(
				layout.barBottom,
			);
		},
	);

	it("puts the reset button right above Mark shot", () => {
		expect(resetSpot(PHONE, of({}).frame)).toEqual({
			x: 356,
			y: 732,
			radius: 22,
		});
	});
});
