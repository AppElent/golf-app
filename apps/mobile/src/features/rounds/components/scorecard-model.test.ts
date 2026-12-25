import { ownerRoundStats } from "@fairway/core/round";
import {
	cardRows,
	cardStats,
	cardStatsBySide,
	hasCardStats,
	statTotals,
} from "./scorecard-model";

describe("cardRows", () => {
	const holes = Array.from({ length: 18 }, (_, i) => ({
		ref: String(i + 1),
		par: 4,
		strokeIndex: i + 1,
	}));

	it("splits Out / In and scores to par over played holes only", () => {
		const [row] = cardRows(
			holes,
			[
				{ holeIndex: 0, playerIndex: 0, strokes: 3 },
				{ holeIndex: 9, playerIndex: 0, strokes: 6 },
			],
			[holes.map(() => 0)],
		);
		expect(row.nines).toEqual([3, 6]);
		expect(row.total).toBe(9);
		expect(row.toPar).toBe("+1");
		expect(row.cells[0].step).toBe("birdie");
		expect(row.scored).toBe(2);
		expect(row.points).toBe(3 + 0);
	});

	it("totals stroke play and Stableford over the 12 holes of a round finished early (APP-2061)", () => {
		const scores = Array.from({ length: 12 }, (_, holeIndex) => ({
			holeIndex,
			playerIndex: 0,
			strokes: 5,
		}));
		const [row] = cardRows(holes, scores, [holes.map(() => 1)]);
		expect(row.total).toBe(60);
		expect(row.toPar).toBe("+12");
		expect(row.scored).toBe(12);
		// Net par on each played hole: 2 points, none for the 6 not played.
		expect(row.points).toBe(24);
	});

	it("shows a pick-up as no score", () => {
		const [row] = cardRows(
			holes.slice(0, 9),
			[{ holeIndex: 0, playerIndex: 0, strokes: 9, nr: true }],
			[holes.map(() => 0)],
		);
		expect(row.cells[0]).toMatchObject({ strokes: null, step: null, nr: true });
		expect(row.nines).toEqual([0]);
		expect(row.toPar).toBeNull();
	});

	it("marks a player skipped on a played hole (APP-894)", () => {
		const [own, guest] = cardRows(
			holes,
			[
				{ holeIndex: 0, playerIndex: 0, strokes: 4 },
				{ holeIndex: 1, playerIndex: 0, strokes: 4 },
				{ holeIndex: 1, playerIndex: 1, nr: true },
				// Undone pick-up: a row without a result.
				{ holeIndex: 2, playerIndex: 0, strokes: 4 },
				{ holeIndex: 2, playerIndex: 1, nr: false },
			],
			[holes.map(() => 0), holes.map(() => 0)],
		);
		const missing = (row: typeof own) =>
			row.cells.flatMap((c, i) => (c.missing ? [i] : []));
		expect(missing(guest)).toEqual([0, 2]);
		expect(missing(own)).toEqual([]);
	});
});

describe("cardStats", () => {
	// Par 4, par 3, par 5, then six par 4s.
	const holes = [4, 3, 5, 4, 4, 4, 4, 4, 4].map((par, i) => ({
		ref: String(i + 1),
		par,
		strokeIndex: i + 1,
	}));
	const scores = [
		{
			holeIndex: 0,
			playerIndex: 0,
			strokes: 5,
			putts: 2,
			fir: false,
			firMiss: "left" as const,
			gir: false,
			bunker: true,
			penalties: 1,
		},
		{
			holeIndex: 1,
			playerIndex: 0,
			strokes: 2,
			putts: 1,
			fir: true,
			gir: true,
		},
		{ holeIndex: 2, playerIndex: 0, nr: true, putts: 3, fir: true, gir: false },
		{
			holeIndex: 3,
			playerIndex: 0,
			strokes: 4,
			putts: 2,
			fir: true,
			gir: true,
		},
		{ holeIndex: 4, playerIndex: 0, strokes: 4, fir: false },
	];

	it("runs the to-par hole by hole and holds it over a pick-up", () => {
		const { cells } = cardStats(holes, scores, 0);
		expect(cells.map((c) => c.toPar)).toEqual([
			1,
			0,
			null,
			0,
			0,
			null,
			null,
			null,
			null,
		]);
		expect(cells[2].nr).toBe(true);
	});

	it("leaves the fairway out on a par 3, and keeps a pick-up's tee shot", () => {
		const { cells } = cardStats(holes, scores, 0);
		expect(cells.map((c) => c.fairway).slice(0, 5)).toEqual([
			"left",
			null,
			"hit",
			"hit",
			"miss",
		]);
	});

	it("totals over played holes, as the round's own stats count them", () => {
		const stats = cardStats(holes, scores, 0);
		expect(statTotals(stats, 0, 9)).toEqual({
			toPar: 0,
			// The pick-up's 3 putts never holed out: not a putting result.
			putts: 5,
			// Holes 1 left, 3 (picked up) hit, 4 hit, 5 missed; the par 3 has none.
			fairway: 50,
			// Holes 1, 2, 3 and 4 have a green, the pick-up's too.
			green: 50,
			bunker: 1,
			penalties: 1,
		});
		const own = ownerRoundStats(holes, scores);
		expect(own.firMade / own.firEligible).toBe(0.5);
		expect(own.putts).toBe(5);
	});

	it("runs the to-par in playing order on a start at hole 10", () => {
		const eighteen = Array.from({ length: 18 }, (_, i) => ({
			ref: String(i + 1),
			par: 4,
			strokeIndex: i + 1,
		}));
		const played = [
			{ holeIndex: 9, playerIndex: 0, strokes: 5 },
			...Array.from({ length: 8 }, (_, i) => ({
				holeIndex: 10 + i,
				playerIndex: 0,
				strokes: 4,
			})),
			{ holeIndex: 0, playerIndex: 0, strokes: 3 },
		];
		const stats = cardStats(eighteen, played, 0, 9);
		expect(stats.cells[17].toPar).toBe(1);
		expect(stats.cells[0].toPar).toBe(0);
		expect(statTotals(stats, 0, 9).toPar).toBe(-1);
		expect(statTotals(stats, 9, 18).toPar).toBe(1);
		expect(statTotals(stats, 0, 18).toPar).toBe(0);
	});

	it("shows nothing on a hole whose strokes were cleared", () => {
		const stats = cardStats(
			holes,
			[
				{
					holeIndex: 0,
					playerIndex: 0,
					putts: 2,
					fir: true,
					gir: true,
					bunker: true,
					penalties: 1,
				},
			],
			0,
		);
		expect(stats.cells[0]).toMatchObject({
			toPar: null,
			putts: null,
			fairway: null,
			green: null,
			bunker: false,
			penalties: 0,
		});
		expect(hasCardStats(stats)).toBe(false);
	});

	it("gives a nine its own to-par", () => {
		const eighteen = Array.from({ length: 18 }, (_, i) => ({
			ref: String(i + 1),
			par: 4,
			strokeIndex: i + 1,
		}));
		const stats = cardStats(
			eighteen,
			[
				{ holeIndex: 0, playerIndex: 0, strokes: 6 },
				{ holeIndex: 9, playerIndex: 0, strokes: 3 },
			],
			0,
		);
		expect(statTotals(stats, 0, 9).toPar).toBe(2);
		expect(statTotals(stats, 9, 18).toPar).toBe(-1);
		expect(statTotals(stats, 0, 18).toPar).toBe(1);
		// No putts, fairways or greens recorded: nothing to total.
		expect(statTotals(stats, 9, 18)).toMatchObject({
			putts: null,
			fairway: null,
			green: null,
		});
	});

	it("shows only the rows a side has anything in", () => {
		expect(cardStats(holes, scores, 0).rows).toEqual({
			putts: true,
			fairway: true,
			green: true,
			bunker: true,
			penalties: true,
		});
		const plain = cardStats(
			holes,
			[
				{
					holeIndex: 0,
					playerIndex: 0,
					strokes: 4,
					bunker: false,
					penalties: 0,
				},
			],
			0,
		);
		expect(hasCardStats(plain)).toBe(false);
	});
});

describe("cardStatsBySide", () => {
	const holes = Array.from({ length: 9 }, (_, i) => ({
		ref: String(i + 1),
		par: 4,
		strokeIndex: i + 1,
	}));

	it("gives the owner's side rows once scored, another side only with stats", () => {
		const scores = [
			{ holeIndex: 0, playerIndex: 0, strokes: 4 },
			{ holeIndex: 0, playerIndex: 1, strokes: 5 },
			{ holeIndex: 0, playerIndex: 2, strokes: 5, putts: 2 },
		];
		const zero = holes.map(() => 0);
		const rows = cardRows(holes, scores, [zero, zero, zero]);
		const sides = cardStatsBySide(holes, scores, rows);
		expect(sides.map(Boolean)).toEqual([true, false, true]);
		const empty = cardRows(holes, [], [zero]);
		expect(cardStatsBySide(holes, [], empty)).toEqual([null]);
	});
});
