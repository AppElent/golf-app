import { describe, expect, it } from "vitest";
import { parTypeAverages, scoringDistribution } from "./par-stats";

const results = [
	{ par: 3, strokes: 3 },
	{ par: 3, strokes: 4 },
	{ par: 4, strokes: 6 },
	{ par: 4, strokes: null },
	{ par: 5, strokes: 4 },
	{ par: 5, strokes: 3 },
];

describe("parTypeAverages", () => {
	it("averages per par, skipping NR holes", () => {
		expect(parTypeAverages(results)).toEqual([
			{ par: 3, average: 3.5, holes: 2 },
			{ par: 4, average: 6, holes: 1 },
			{ par: 5, average: 3.5, holes: 2 },
		]);
	});
});

describe("scoringDistribution", () => {
	it("buckets scores to par", () => {
		expect(scoringDistribution(results)).toEqual({
			albatross: 0,
			eagle: 1,
			birdie: 1,
			par: 1,
			bogey: 1,
			double: 1,
		});
	});

	it("counts an albatross as its own bucket, not as an eagle", () => {
		// Par 5 in 2 and par 4 in 1 are both three under; par 5 in 3 is an eagle.
		expect(
			scoringDistribution([
				{ par: 5, strokes: 2 },
				{ par: 4, strokes: 1 },
				{ par: 5, strokes: 3 },
				{ par: 3, strokes: 1 },
			]),
		).toEqual({
			albatross: 2,
			eagle: 2,
			birdie: 0,
			par: 0,
			bogey: 0,
			double: 0,
		});
	});

	it("is all zero without scored holes", () => {
		expect(
			Object.values(scoringDistribution([{ par: 4, strokes: null }])),
		).toEqual([0, 0, 0, 0, 0, 0]);
	});
});
