import type { RailTarget } from "@fairway/core/hole-view";
import { mergeNeighbours, railLayout } from "./rail-layout";

const at = { lat: 52, lng: 5 };
const bunker = (
	meters: number,
	carry: number,
	side: RailTarget["side"] = "left",
): RailTarget => ({
	kind: "bunker",
	at: { ...at, lat: meters },
	meters,
	carry,
	side,
});
const green: RailTarget[] = [
	{ kind: "back", at, meters: 425 },
	{ kind: "center", at, meters: 413 },
	{ kind: "front", at, meters: 401 },
];

describe("mergeNeighbours", () => {
	it("joins bunkers on one side, up to 15 m apart", () => {
		const rows = mergeNeighbours([
			bunker(427, 435),
			bunker(415, 424),
			bunker(412, 421),
			bunker(335, 346),
		]);
		expect(rows).toMatchObject([
			// A tap aims at the nearest of them.
			{ meters: 412, carry: 435, count: 3, at: { lat: 412 } },
			{ meters: 335, carry: 346, count: 1 },
		]);
	});

	it("looks past what lies between, but not across the hole", () => {
		const rows = mergeNeighbours([
			bunker(220, 230),
			bunker(215, 225, "right"),
			bunker(200, 210),
		]);
		expect(rows.map(({ side, count }) => [side, count])).toEqual([
			["right", 1],
			["left", 2],
		]);
	});

	it("keeps the furthest carry of one inside another", () => {
		expect(mergeNeighbours([bunker(210, 220), bunker(200, 260)])).toMatchObject(
			[{ meters: 200, carry: 260 }],
		);
	});

	it("never joins the green's distances", () => {
		expect(mergeNeighbours(green)).toHaveLength(3);
	});
});

describe("railLayout", () => {
	// Two pairs of neighbours; 51 + 59 + 51 + 4 × 66 and the space around them.
	const targets = [
		...green,
		bunker(390, 395),
		bunker(380, 385),
		bunker(200, 205),
		bunker(190, 195),
	];
	const { row: normal } = railLayout(targets, 1000, 1).form;
	const step = (room: number, fontScale = 1) => {
		const { rows, form, scale, scrolls } = railLayout(targets, room, fontScale);
		return { rows: rows.length, row: form.row, scale, scrolls };
	};

	it("gives up size before it gives up rows, and rows before it scrolls", () => {
		expect(step(445)).toEqual({ rows: 7, row: 51, scale: 1, scrolls: false });
		expect(step(444)).toEqual({ rows: 7, row: 44, scale: 1, scrolls: false });
		expect(step(335)).toEqual({ rows: 5, row: 44, scale: 1, scrolls: false });
		expect(step(243)).toEqual({ rows: 5, row: 36, scale: 1, scrolls: false });
		expect(step(200)).toEqual({ rows: 5, row: 36, scale: 1, scrolls: true });
		expect(normal).toBe(51);
	});

	it("follows the phone's text size up to its cap", () => {
		expect(step(1000, 1.1).scale).toBe(1.1);
		expect(step(1000, 3).scale).toBe(1.25);
		expect(step(1000, 0.8).scale).toBe(1);
	});

	it("shrinks larger text once the rows are merged", () => {
		// 5 rows: 228 × the scale, and 16 around them.
		expect(step(301, 1.25)).toMatchObject({ rows: 5, row: 44, scale: 1.25 });
		expect(step(300, 1.25)).toMatchObject({ rows: 5, row: 44, scale: 1.12 });
		expect(step(250, 1.25)).toMatchObject({ rows: 5, row: 44, scale: 1 });
		// Never larger than the phone's own.
		expect(step(260, 1.1)).toMatchObject({ row: 44, scale: 1 });
	});
});
