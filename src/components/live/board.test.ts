import { describe, expect, it } from "vitest";
import type { LiveCompetition } from "../../../convex/competitions";
import { boardRows, cellClass, signed } from "./board";

const holes = Array.from({ length: 9 }, (_, i) => ({
	ref: String(i + 1),
	par: 4,
	strokeIndex: i + 1,
}));

function competition(
	flights: LiveCompetition["flights"],
	overrides: Partial<LiveCompetition> = {},
): LiveCompetition {
	return {
		name: "Kerstwedstrijd",
		date: "2026-12-26",
		code: "K7M4QP",
		courseName: "De Oude Maas",
		holes,
		tees: [{ name: "Geel", courseRating: 35.2, slopeRating: 125 }],
		format: "stableford",
		scoring: "net",
		signupOpen: true,
		finished: false,
		flights,
		...overrides,
	};
}

const empty = () => holes.map(() => null);

describe("boardRows", () => {
	it("ranks players across flights by score against handicap", () => {
		const rows = boardRows(
			competition([
				{
					number: 1,
					startHoleIndex: 0,
					players: [
						{
							name: "Anna",
							tee: 0,
							playingHandicap: 9,
							results: [4, ...empty().slice(1)],
						},
						{ name: "Bas", tee: 0, results: empty() },
					],
				},
				{
					number: 2,
					startHoleIndex: 4,
					players: [
						{
							name: "Cor",
							tee: 0,
							playingHandicap: 0,
							results: [...empty().slice(0, 4), 3, ...empty().slice(5)],
						},
					],
				},
			]),
		);
		expect(rows.map((r) => [r.name, r.position, r.thru, r.relative])).toEqual([
			// Anna: net birdie (3 points, +1); Cor: birdie off scratch (3 points, +1).
			["Anna", "T1", 1, 1],
			["Cor", "T1", 1, 1],
			// Not started: last, no position.
			["Bas", "–", 0, 0],
		]);
		expect(rows[0].received).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1]);
		expect(rows[1].received).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("gives no strokes in a gross competition", () => {
		const [row] = boardRows(
			competition(
				[
					{
						number: 1,
						startHoleIndex: 0,
						players: [
							{ name: "Anna", tee: 0, playingHandicap: 18, results: empty() },
						],
					},
				],
				{ scoring: "gross" },
			),
		);
		expect(row.received.every((n) => n === 0)).toBe(true);
	});
});

describe("cellClass", () => {
	const hole = holes[0];
	it("circles under par and squares over par, against net par", () => {
		expect(cellClass(hole, 3, 0)).toContain("bg-birdie-fill");
		expect(cellClass(hole, 2, 0)).toContain("bg-eagle-fill");
		expect(cellClass(hole, 4, 0)).toBe("text-ink");
		expect(cellClass(hole, 5, 1)).toBe("text-ink");
		expect(cellClass(hole, 5, 0)).toContain("bg-bogey-fill");
		expect(cellClass(hole, 6, 0)).toContain("bg-double-fill");
		expect(cellClass(hole, 8, 0)).toContain("bg-triple-fill");
	});

	it("marks a pick-up and leaves an open hole plain", () => {
		expect(cellClass(hole, "nr", 0)).toContain("bg-triple-fill");
		expect(cellClass(hole, null, 0)).toBe("text-stone");
	});
});

describe("signed", () => {
	it("writes a sign and a real minus", () => {
		expect(signed(3)).toBe("+3");
		expect(signed(0)).toBe("0");
		expect(signed(-2)).toBe("−2");
	});
});
