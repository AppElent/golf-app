import { describe, expect, it } from "vitest";
import {
	adjustedGrossScore,
	countingDifferentials,
	courseHandicap,
	differentialTrend,
	expectedNineHoleDifferential,
	formatHandicapIndex,
	noDifferentialReason,
	parseHandicapIndex,
	playingHandicap,
	playingHandicapPreview,
	ratedHoles,
	roundDifferential,
	roundPlayingHandicap,
	scoreDifferential,
	TREND_ROUNDS,
	WHS_WINDOW,
	wouldBeFromHistory,
	wouldBeIndex,
} from "./handicap";

describe("courseHandicap / playingHandicap", () => {
	it("applies the WHS formula HI × slope/113 + (CR − par)", () => {
		expect(courseHandicap(11.5, 132, 72.1, 72)).toBeCloseTo(13.53, 1);
	});

	it("rounds playing handicap to the nearest integer", () => {
		expect(playingHandicap(11.5, 132, 72.1, 72)).toBe(14);
	});
});

describe("roundPlayingHandicap", () => {
	const eighteenHoleTee = { courseRating: 71.8, slopeRating: 129 };
	const nineHoleTee = { courseRating: 26.7, slopeRating: 84 };

	it("tells 9-hole from 18-hole ratings", () => {
		expect(ratedHoles(71.8)).toBe(18);
		expect(ratedHoles(26.7)).toBe(9);
	});

	it("is the plain playing handicap for 18 holes", () => {
		expect(roundPlayingHandicap(18, eighteenHoleTee, 72, 18)).toBe(
			playingHandicap(18, 129, 71.8, 72),
		);
	});

	it("halves index and rating for one nine of an 18-hole course", () => {
		// 9 × 129/113 + (35.9 − 36) = 10.17 → 10 (not 18-hole CR minus 9-hole par)
		expect(roundPlayingHandicap(18, eighteenHoleTee, 36, 9)).toBe(10);
	});

	it("halves the index on a 9-hole-rated course", () => {
		// 9 × 84/113 + (26.7 − 27) = 6.39 → 6
		expect(roundPlayingHandicap(18, nineHoleTee, 27, 9)).toBe(6);
	});

	it("doubles a 9-hole rating when the loop is played twice", () => {
		// 18 × 84/113 + (53.4 − 54) = 12.78 → 13
		expect(roundPlayingHandicap(18, nineHoleTee, 54, 18)).toBe(13);
	});
});

describe("adjustedGrossScore", () => {
	const holes = [
		{ par: 4, strokeIndex: 10 },
		{ par: 3, strokeIndex: 18 },
	];

	it("caps each hole at net double bogey", () => {
		expect(adjustedGrossScore(holes, [9, 4], 0)).toBe(10);
	});

	it("raises the cap by strokes received over the round's holes", () => {
		// Handicap 3 over two holes: SI 10 gets 2, SI 18 gets 1.
		expect(adjustedGrossScore(holes, [9, 9], 3)).toBe(8 + 6);
	});
});

describe("scoreDifferential", () => {
	it("computes (113/slope) × (AGS − CR) to one decimal", () => {
		expect(scoreDifferential(82, 72.1, 132)).toBeCloseTo(8.5, 5);
	});
});

describe("roundDifferential", () => {
	const nine = Array.from({ length: 9 }, (_, i) => ({
		par: 4,
		strokeIndex: i * 2 + 1,
	}));
	const tee = { courseRating: 72, slopeRating: 113 };

	it("18 holes: the plain differential on the full rating", () => {
		const holes = [...nine, ...nine];
		expect(
			roundDifferential({
				holes,
				strokes: holes.map(() => 5),
				playingHandicap: 18,
				tee,
			}),
		).toBe(18);
	});

	it("9 holes: half rating plus the expected 9-hole differential", () => {
		// 45 on CR 36 / slope 113 = 9.0, plus expected for 14.0 = 8.5.
		expect(expectedNineHoleDifferential(14)).toBe(8.5);
		expect(
			roundDifferential({
				holes: nine,
				strokes: nine.map(() => 5),
				playingHandicap: 7,
				handicapIndex: 14,
				tee,
			}),
		).toBe(17.5);
	});

	it("9 holes on a 9-hole rating use it as is", () => {
		expect(
			roundDifferential({
				holes: nine,
				strokes: nine.map(() => 5),
				playingHandicap: 7,
				handicapIndex: 14,
				tee: { courseRating: 36, slopeRating: 113 },
			}),
		).toBe(17.5);
	});

	it("is null with a missing stroke, an odd hole count or no index on 9", () => {
		const base = { playingHandicap: 7, tee };
		expect(
			roundDifferential({
				...base,
				holes: nine,
				strokes: [...nine.map(() => 5).slice(1), null],
				handicapIndex: 14,
			}),
		).toBeNull();
		expect(
			roundDifferential({
				...base,
				holes: nine.slice(0, 6),
				strokes: [5, 5, 5, 5, 5, 5],
				handicapIndex: 14,
			}),
		).toBeNull();
		expect(
			roundDifferential({ ...base, holes: nine, strokes: nine.map(() => 5) }),
		).toBeNull();
	});
});

describe("roundDifferential for a round finished early (WHS 2024)", () => {
	const nine = Array.from({ length: 9 }, (_, i) => ({
		par: 4,
		strokeIndex: i * 2 + 1,
	}));
	const holes = [...nine, ...nine];
	const tee = { courseRating: 72, slopeRating: 113 };
	const base = {
		holes,
		strokes: holes.map(() => 5),
		playingHandicap: 18,
		handicapIndex: 14,
		tee,
	};
	const first = (n: number) => Array.from({ length: n }, (_, i) => i);

	it("14 of 18: holes played on a prorated rating plus 4 expected holes", () => {
		// 70 on 72 × 14/18 = 56 → 14.0; expected 8.5 × 4/9 = 3.78 → 17.8.
		expect(roundDifferential({ ...base, played: first(14) })).toBe(17.8);
	});

	it("12 of 18 in any order: only which holes and how many matter", () => {
		const played = [0, 2, 4, 6, 8, 9, 11, 12, 13, 15, 16, 17];
		// 60 on 48 → 12.0; expected 8.5 × 6/9 = 5.67 → 17.7.
		expect(roundDifferential({ ...base, played })).toBe(17.7);
		expect(roundDifferential({ ...base, played: first(12) })).toBe(17.7);
	});

	it("caps each played hole at net double bogey", () => {
		const strokes = holes.map((_, i) => (i === 0 ? 12 : 5));
		// Hole 1 counts 7 (par 4 + 2 + 1 stroke): 72 on 56 → 16.0 + 3.78.
		expect(roundDifferential({ ...base, strokes, played: first(14) })).toBe(
			19.8,
		);
	});

	it("9 of 18 is the 9-hole rule", () => {
		expect(roundDifferential({ ...base, played: first(9) })).toBe(17.5);
	});

	it("is null under 9 holes, without an index, or with a played hole unscored", () => {
		expect(roundDifferential({ ...base, played: first(8) })).toBeNull();
		expect(
			roundDifferential({
				...base,
				handicapIndex: undefined,
				played: first(14),
			}),
		).toBeNull();
		const strokes = holes.map((_, i) => (i === 3 ? null : 5));
		expect(
			roundDifferential({ ...base, strokes, played: first(14) }),
		).toBeNull();
		// Unplayed holes may be blank.
		expect(
			roundDifferential({
				...base,
				strokes: holes.map((_, i) => (i < 14 ? 5 : null)),
				played: first(14),
			}),
		).toBe(17.8);
	});

	it("a 9-hole round must be played whole", () => {
		expect(
			roundDifferential({
				...base,
				holes: nine,
				strokes: nine.map(() => 5),
				playingHandicap: 7,
				played: first(8),
			}),
		).toBeNull();
	});

	it("says a round under 9 holes is too short to count", () => {
		expect(noDifferentialReason(18, 8)).toBe("tooFewHoles");
		expect(noDifferentialReason(9, 8)).toBe("tooFewHoles");
		expect(noDifferentialReason(18, 9)).toBeNull();
		expect(noDifferentialReason(9, 9)).toBeNull();
		expect(noDifferentialReason(6, 3)).toBeNull();
	});
});

describe("wouldBeIndex", () => {
	it("returns null with fewer than 3 differentials", () => {
		expect(wouldBeIndex([8.5, 10.1])).toBeNull();
	});

	it("uses lowest 1 minus 2.0 at exactly 3 differentials", () => {
		expect(wouldBeIndex([8.5, 10.2, 12.0])).toBeCloseTo(6.5, 5);
	});

	it("uses average of lowest 2 minus 1.0 at 6 differentials", () => {
		expect(wouldBeIndex([12, 9, 14, 8, 11, 10])).toBeCloseTo(7.5, 5);
	});

	it("averages the best 8 of the most recent 20", () => {
		const diffs = Array.from({ length: 20 }, (_, i) => i + 1);
		expect(wouldBeIndex(diffs)).toBeCloseTo(4.5, 5);
	});

	it("only looks at the most recent 20", () => {
		const old = [0, 0, 0, 0, 0];
		const recent = Array.from({ length: 20 }, (_, i) => i + 1);
		expect(wouldBeIndex([...old, ...recent])).toBeCloseTo(4.5, 5);
	});
});

describe("countingDifferentials", () => {
	const values = (differentials: number[]) =>
		countingDifferentials(differentials).map((i) => differentials[i]);

	it("is empty below 3 differentials", () => {
		expect(countingDifferentials([])).toEqual([]);
		expect(countingDifferentials([10, 12])).toEqual([]);
	});

	// 24.0 down to 0.0, so the newest rounds are the best ones.
	const improving = Array.from({ length: 25 }, (_, i) => 24 - i);
	it.each([
		[3, 1],
		[5, 1],
		[6, 2],
		[19, 7],
		[20, 8],
	])("of %i rounds counts the best %i", (rounds, count) => {
		const differentials = improving.slice(0, rounds);
		expect(values(differentials)).toEqual(
			[...differentials].sort((a, b) => a - b).slice(0, count),
		);
	});

	it("of 25 rounds counts 8 of the latest 20, never an older one", () => {
		// The 5 oldest are the best ever played.
		const differentials = [
			...[1, 1, 1, 1, 1],
			...Array.from({ length: 20 }, (_, i) => 10 + i),
		];
		expect(countingDifferentials(differentials)).toEqual([
			5, 6, 7, 8, 9, 10, 11, 12,
		]);
	});

	it("counts the newest of equal differentials", () => {
		expect(countingDifferentials([12, 15, 12])).toEqual([2]);
	});
});

describe("differentialTrend", () => {
	const history = (differentials: (number | null)[]) =>
		differentials.map((differential, id) => ({ id, differential }));
	/** 45 rounds, newest first, with no order in the values. */
	const many = history(
		Array.from({ length: 45 }, (_, i) => 10 + ((i * 7) % 13)),
	);

	it("is oldest first, with the index from the third round on", () => {
		const trend = differentialTrend(history([16, 22, 18, 20]));
		expect(trend.map((p) => p.round.id)).toEqual([3, 2, 1, 0]);
		expect(trend.map((p) => p.differential)).toEqual([20, 18, 22, 16]);
		expect(trend.map((p) => p.index)).toEqual([null, null, 16, 15]);
		expect(trend.map((p) => p.counts)).toEqual([false, false, false, true]);
	});

	it("shows 20 points and looks back 20 rounds at each", () => {
		const trend = differentialTrend(many.slice(0, TREND_ROUNDS));
		expect(trend).toHaveLength(20);
		expect(trend.filter((p) => p.counts)).toHaveLength(8);
		// The rows past TREND_ROUNDS would change nothing.
		expect(trend).toEqual(differentialTrend(many));
		expect(trend[0].index).toBe(wouldBeFromHistory(many.slice(19, 39)).index);
	});

	it("gives a round without a differential no point", () => {
		const rounds = history([20, null, 18, null, 22]);
		expect(differentialTrend(rounds).map((p) => p.round.id)).toEqual([4, 2, 0]);
	});

	it.each([0, 1, 2, 3])(
		"ends at the index Home shows, also with rounds that don't count (%i)",
		(gap) => {
			const rounds = many.map((round, i) =>
				i % 4 === gap ? { ...round, differential: null } : round,
			);
			const trend = differentialTrend(rounds.slice(0, TREND_ROUNDS));
			const current = wouldBeFromHistory(rounds.slice(0, WHS_WINDOW));
			expect(trend).toHaveLength(current.counted);
			expect(trend.at(-1)?.index).toBe(current.index);
		},
	);
});

describe("parseHandicapIndex", () => {
	it.each([
		["18.4", 18.4],
		["18,4", 18.4],
		[" 7 ", 7],
		["+1.2", -1.2],
		["-1.5", -1.5],
		["54", 54],
		["18,", 18],
		[".5", 0.5],
	])("reads %s", (text, value) => {
		expect(parseHandicapIndex(text)).toEqual({ valid: true, value });
	});
	it("takes blank text as no index", () => {
		expect(parseHandicapIndex("  ")).toEqual({ valid: true, value: null });
	});
	it.each(["55", "18.45", "abc", "+11", "1.2.3", "."])("refuses %s", (text) => {
		expect(parseHandicapIndex(text)).toEqual({ valid: false, value: null });
	});
});

describe("formatHandicapIndex", () => {
	it("writes plus handicaps with a plus", () => {
		expect(formatHandicapIndex(-1.2)).toBe("+1.2");
		expect(formatHandicapIndex(18.4)).toBe("18.4");
	});
});

describe("playingHandicapPreview", () => {
	const tee = { slopeRating: 130, courseRating: 72.1 };
	it("needs a valid index, a tee and a par", () => {
		expect(playingHandicapPreview("18", tee, 72, 18)).toBe(21);
		expect(playingHandicapPreview("abc", tee, 72, 18)).toBeUndefined();
		expect(playingHandicapPreview("18", undefined, 72, 18)).toBeUndefined();
		expect(playingHandicapPreview("18", tee, 0, 0)).toBeUndefined();
		expect(playingHandicapPreview("18", tee, 0, 18)).toBeUndefined();
	});
	it("plays a 9-hole loop off half the index and half the rating", () => {
		// 9 × 130/113 + (36.05 − 36) = 10.4 → 10
		expect(playingHandicapPreview("18", tee, 36, 9)).toBe(10);
	});
});

describe("wouldBeFromHistory", () => {
	it("needs three differentials, skipping rounds that don't count", () => {
		expect(
			wouldBeFromHistory([{ differential: 20 }, { differential: null }]),
		).toEqual({ index: null, counted: 1 });
	});
	it("reads history newest first", () => {
		const rounds = [30, 20, null, 10].map((differential) => ({ differential }));
		// Oldest first: 10, 20, 30 → best 1 of 3 minus 2 = 8.
		expect(wouldBeFromHistory(rounds)).toEqual({
			index: 8,
			counted: 3,
		});
	});
});
