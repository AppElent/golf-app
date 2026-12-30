import { describe, expect, it } from "vitest";
import type { HoleScore, OwnerRoundStats } from "./round";
import {
	aggregateStats,
	filterRounds,
	holeAverages,
	type RoundStatInput,
	recoveryStats,
	statSamples,
	teeClubFairways,
	usualTeeClub,
} from "./stats";

const round = ({
	holeCount = 18,
	...owner
}: Partial<OwnerRoundStats> & { holeCount?: number } = {}): RoundStatInput => ({
	holeCount,
	owner: {
		strokes: 90,
		vsPar: 18,
		putts: 34,
		holesWithPutts: 18,
		firMade: 8,
		firEligible: 14,
		firMissLeft: 0,
		firMissRight: 0,
		girMade: 6,
		girHoles: 18,
		...owner,
	},
});

describe("aggregateStats", () => {
	it("returns nulls for an empty history", () => {
		expect(aggregateStats([])).toEqual({
			rounds: 0,
			avgScore: null,
			avgVsPar: null,
			avgScore9: null,
			avgVsPar9: null,
			puttsPer18: null,
			firPct: null,
			firMissLeftPct: null,
			girPct: null,
		});
	});

	it("averages 18-hole scores and pools rate stats", () => {
		const s = aggregateStats([
			round({ strokes: 90, vsPar: 18, firMade: 7, girMade: 6 }),
			round({ strokes: 84, vsPar: 12, firMade: 9, girMade: 8 }),
		]);
		expect(s.rounds).toBe(2);
		expect(s.avgScore).toBe(87);
		expect(s.avgVsPar).toBe(15);
		// FIR pooled: (7 + 9) / (14 + 14) = 0.571..
		expect(s.firPct).toBeCloseTo(0.5714, 3);
		// GIR pooled: (6 + 8) / (18 + 18) = 0.388..
		expect(s.girPct).toBeCloseTo(0.3889, 3);
		// Putts per 18: (34 + 34) / (18 + 18) * 18 = 34
		expect(s.puttsPer18).toBe(34);
	});

	it("averages 9-hole rounds separately and keeps their rate stats", () => {
		const s = aggregateStats([
			round({ holeCount: 18, strokes: 90, vsPar: 18 }),
			round({
				holeCount: 9,
				strokes: 46,
				vsPar: 10,
				putts: 17,
				holesWithPutts: 9,
				firEligible: 7,
				girHoles: 9,
				firMade: 4,
				girMade: 3,
			}),
		]);
		expect(s.avgScore).toBe(90); // only the 18-hole round
		expect(s.avgScore9).toBe(46); // 9-hole rounds average on their own
		expect(s.avgVsPar9).toBe(10);
		expect(s.firPct).toBeCloseTo((8 + 4) / (14 + 7), 4);
	});

	it("pools the sides of missed fairways", () => {
		const s = aggregateStats([
			round({ firMissLeft: 3, firMissRight: 1 }),
			round({ firMissLeft: 0, firMissRight: 4 }),
			round(),
		]);
		expect(s.firMissLeftPct).toBeCloseTo(3 / 8, 4);
	});

	it("ignores rounds with no putts recorded in the putts figure", () => {
		const s = aggregateStats([round({ putts: null, holesWithPutts: 0 })]);
		expect(s.puttsPer18).toBeNull();
	});
});

/** A finished round in which the owner entered nothing at all. */
const unscored = (holeCount = 18) =>
	round({
		holeCount,
		strokes: 0,
		vsPar: 0,
		putts: null,
		holesWithPutts: 0,
		firMade: 0,
		firEligible: 0,
		girMade: 0,
		girHoles: 0,
	});

const nineHoler = round({
	holeCount: 9,
	strokes: 46,
	vsPar: 10,
	putts: 17,
	holesWithPutts: 9,
	firMade: 4,
	firEligible: 7,
	girMade: 3,
	girHoles: 9,
});

describe("aggregateStats on sparse data", () => {
	it("never averages in an 18-hole round without owner scores", () => {
		const s = aggregateStats([unscored()]);
		expect(s.rounds).toBe(1);
		expect(s.avgScore).toBeNull();
		expect(s.avgVsPar).toBeNull();
		expect(s.puttsPer18).toBeNull();
		expect(s.firPct).toBeNull();
		expect(s.girPct).toBeNull();
	});

	it("keeps an unscored round out of an average with scored rounds", () => {
		const s = aggregateStats([unscored(), round({ strokes: 88, vsPar: 16 })]);
		expect(s.avgScore).toBe(88);
		expect(s.avgVsPar).toBe(16);
	});

	it("leaves the 18-hole averages empty after one 9-hole round", () => {
		const s = aggregateStats([nineHoler]);
		expect(s.avgScore).toBeNull();
		expect(s.avgVsPar).toBeNull();
		expect(s.avgScore9).toBe(46);
		expect(s.puttsPer18).toBe(34);
	});
});

describe("statSamples", () => {
	it("is empty without rounds", () => {
		expect(statSamples([])).toEqual({
			score18: { rounds: 0, holes: 0 },
			score9: { rounds: 0, holes: 0 },
			putts: { rounds: 0, holes: 0, nineOnly: false },
			fir: { made: 0, of: 0 },
			gir: { made: 0, of: 0 },
		});
	});

	it("marks a per-18 value from one 9-hole round as from 9 holes", () => {
		const s = statSamples([nineHoler]);
		expect(s.score18).toEqual({ rounds: 0, holes: 0 });
		expect(s.score9).toEqual({ rounds: 1, holes: 9 });
		expect(s.putts).toEqual({ rounds: 1, holes: 9, nineOnly: true });
		expect(s.fir).toEqual({ made: 4, of: 7 });
		expect(s.gir).toEqual({ made: 3, of: 9 });
	});

	it("counts nothing from an 18-hole round without owner scores", () => {
		const s = statSamples([unscored(), unscored(9)]);
		expect(s.score18.rounds).toBe(0);
		expect(s.score9.rounds).toBe(0);
		expect(s.putts.rounds).toBe(0);
	});

	it("pools mixed 9 and 18-hole rounds", () => {
		const s = statSamples([round(), nineHoler, unscored()]);
		expect(s.score18).toEqual({ rounds: 1, holes: 18 });
		expect(s.score9).toEqual({ rounds: 1, holes: 9 });
		expect(s.putts).toEqual({ rounds: 2, holes: 27, nineOnly: false });
		expect(s.fir).toEqual({ made: 12, of: 21 });
		expect(s.gir).toEqual({ made: 9, of: 27 });
	});

	it("reports n = 0 for fairways and greens without a recorded result", () => {
		const s = statSamples([
			round({ firMade: 0, firEligible: 0, girMade: 0, girHoles: 0 }),
		]);
		expect(s.fir).toEqual({ made: 0, of: 0 });
		expect(s.gir).toEqual({ made: 0, of: 0 });
		const a = aggregateStats([
			round({ firMade: 0, firEligible: 0, girMade: 0, girHoles: 0 }),
		]);
		expect(a.firPct).toBeNull();
		expect(a.girPct).toBeNull();
	});
});

describe("holeAverages", () => {
	const card = (from: number, to: number, pars: Record<number, number> = {}) =>
		Array.from({ length: to - from + 1 }, (_, i) => ({
			ref: String(from + i),
			par: pars[from + i] ?? 4,
		}));
	const own = (
		holeIndex: number,
		result: Partial<HoleScore>,
		playerIndex = 0,
	): HoleScore => ({ holeIndex, playerIndex, ...result });
	const of = (result: ReturnType<typeof holeAverages>, ref: string) =>
		result.holes.find((h) => h.ref === ref);

	it("has nothing without rounds or results", () => {
		expect(holeAverages([])).toEqual({ rounds: 0, holes: [] });
		expect(holeAverages([{ holes: card(1, 18), scores: [] }])).toEqual({
			rounds: 0,
			holes: [],
		});
	});

	it("averages each stat over the holes that recorded it", () => {
		const result = holeAverages([
			{
				holes: card(1, 18),
				scores: [own(0, { strokes: 5, putts: 2, fir: true, gir: false })],
			},
			{
				holes: card(1, 18),
				scores: [own(0, { strokes: 4, putts: 1, fir: false })],
			},
			{ holes: card(1, 18), scores: [own(0, { strokes: 6 })] },
		]);
		expect(result).toEqual({
			rounds: 3,
			holes: [{ ref: "1", strokes: 5, putts: 1.5, firPct: 0.5, girPct: 0 }],
		});
	});

	it("pools a hole by its number: full, nine-hole and back-nine rounds", () => {
		const result = holeAverages([
			{ holes: card(1, 18), scores: [own(9, { strokes: 4 })] },
			// A round of the back nine alone: hole 10 is its first hole.
			{ holes: card(10, 18), scores: [own(0, { strokes: 6 })] },
			{ holes: card(1, 9), scores: [own(0, { strokes: 7 })] },
			// Started on 10: the card order, so hole 10 is still index 9.
			{
				holes: card(1, 18),
				scores: [own(9, { strokes: 5 }), own(0, { strokes: 3 })],
			},
		]);
		expect(result.rounds).toBe(4);
		expect(of(result, "10")?.strokes).toBe(5);
		expect(of(result, "1")?.strokes).toBe(5);
	});

	it("ignores retained stats after strokes are cleared", () => {
		const cleared = own(0, { putts: 2, fir: true, gir: false });
		expect(holeAverages([{ holes: card(1, 9), scores: [cleared] }])).toEqual({
			rounds: 0,
			holes: [],
		});
	});

	it("leaves a picked-up hole out of strokes and putts, not its fairway", () => {
		const result = holeAverages([
			{
				holes: card(1, 9),
				scores: [own(0, { strokes: 4, putts: 2, fir: true })],
			},
			{
				holes: card(1, 9),
				scores: [own(0, { nr: true, strokes: 9, putts: 4, fir: false })],
			},
		]);
		expect(of(result, "1")).toEqual({
			ref: "1",
			strokes: 4,
			putts: 2,
			firPct: 0.5,
			girPct: null,
		});
	});

	it("doesn't count a round of only picked-up holes", () => {
		expect(
			holeAverages([{ holes: card(1, 9), scores: [own(0, { nr: true })] }]),
		).toEqual({ rounds: 0, holes: [] });
	});

	it("has no fairway on a par 3", () => {
		const result = holeAverages([
			{
				holes: card(1, 9, { 3: 3 }),
				scores: [own(2, { strokes: 3, fir: true, gir: true })],
			},
		]);
		expect(of(result, "3")).toMatchObject({ firPct: null, girPct: 1 });
	});

	it("counts the owner only", () => {
		expect(
			holeAverages([
				{ holes: card(1, 9), scores: [own(0, { strokes: 3 }, 1)] },
			]),
		).toEqual({ rounds: 0, holes: [] });
	});
});

it("pools recovery chances and excludes unknown directions without losing measured zeroes", () => {
	const miss = { par: 4, strokes: 5, gir: false };
	const result = recoveryStats([
		miss,
		{ ...miss, strokes: 4, girMiss: "short", bunker: true },
		{ ...miss, girMiss: "right" },
		{ ...miss, gir: true, bunker: true },
		{ ...miss, strokes: null, bunker: true },
		{ par: 0, strokes: 5, bunker: true },
	]);
	expect(result).toEqual({
		scrambling: { made: 1, of: 3, share: 1 / 3 },
		sand: { made: 1, of: 2, share: 0.5 },
		known: 2,
		unknown: 2,
		shares: { short: 0.5, right: 0.5, left: 0, long: 0 },
	});
	expect(recoveryStats([miss])).toMatchObject({
		scrambling: { share: 0 },
		sand: { share: null },
		shares: { short: null },
	});
	expect(recoveryStats([]).scrambling.share).toBeNull();
});
it("filters by course before the window, using local calendar dates across leap years", () => {
	const today = new Date(2024, 1, 29, 17);
	const round = (y: number, m: number, d: number) => ({
		startedAt: new Date(y, m, d).getTime(),
		courseId: "a",
	});
	const current = round(2024, 0, 1),
		boundary = round(2023, 1, 28),
		old = round(2023, 1, 27);
	const rows = [
		...Array.from({ length: 21 }, () => ({ ...current, courseId: "b" })),
		current,
		boundary,
		old,
	];
	expect(filterRounds(rows, "recent", null, today)).toHaveLength(20);
	expect(filterRounds(rows, "recent", "a", today)).toEqual([
		current,
		boundary,
		old,
	]);
	expect(filterRounds(rows, "year", "a", today)).toEqual([current]);
	expect(filterRounds(rows, "rolling", "a", today)).toEqual([
		current,
		boundary,
	]);
	expect(filterRounds(rows, "all", null, today)).toHaveLength(24);
});

describe("teeClubFairways (APP-1320)", () => {
	// The rows without their keys, where only the counts matter.
	const rows = (...args: Parameters<typeof teeClubFairways>) =>
		teeClubFairways(...args).map(({ key: _, ...row }) => row);

	it("counts par 4 and 5 tee shots per club, most used first", () => {
		expect(
			rows([
				{ par: 4, teeClub: "Driver", fir: true },
				{ par: 5, teeClub: "driver ", fir: false },
				{ par: 4, teeClub: "Driver" },
				{ par: 4, teeClub: "3w", fir: true },
				{ par: 3, teeClub: "7i", fir: true },
				{ par: 6, teeClub: "3w", fir: false },
				{ par: 4, fir: true },
			]),
		).toEqual([
			{ club: "Driver", teeShots: 3, known: 2, hit: 1, share: 0.5 },
			{ club: "3w", teeShots: 1, known: 1, hit: 1, share: 1 },
		]);
	});

	it("shows no share without a recorded result, and nothing without clubs", () => {
		expect(rows([{ par: 4, teeClub: "5i" }])).toEqual([
			{ club: "5i", teeShots: 1, known: 0, hit: 0, share: null },
		]);
		expect(rows([{ par: 4, fir: true }])).toEqual([]);
	});

	it("counts clubs the golfer chose, not an untouched starting club (APP-2344)", () => {
		expect(
			rows([
				{ par: 4, teeClub: "Driver", fir: true },
				{ par: 4, teeClub: "Driver", fir: false, teeClubDefault: true },
				{ par: 5, teeClub: "3w", teeClubDefault: true },
				// Saved before the mark existed: counted as before.
				{ par: 4, teeClub: "Driver", fir: false },
			]),
		).toEqual([{ club: "Driver", teeShots: 2, known: 2, hit: 1, share: 0.5 }]);
	});

	it("keeps a renamed club in one row under its current name (APP-2344)", () => {
		const bag = [{ _id: "c1", name: "3 Wood" }];
		expect(
			rows(
				[
					{ par: 4, teeClub: "3w", teeClubId: "c1", fir: true },
					{ par: 5, teeClub: "3 Wood", teeClubId: "c1", fir: false },
					// An older row without an id, under the current name.
					{ par: 4, teeClub: "3 wood ", fir: true },
				],
				bag,
			),
		).toEqual([
			{ club: "3 Wood", teeShots: 3, known: 3, hit: 2, share: 2 / 3 },
		]);
	});

	it("shows a club gone from the bag, or saved without id, by its saved name", () => {
		expect(
			rows(
				[
					// c9 was deleted from the bag.
					{ par: 4, teeClub: "2i", teeClubId: "c9", fir: true },
					{ par: 4, teeClub: "2I ", fir: false },
					{ par: 4, teeClub: "5w", fir: true },
				],
				[{ _id: "c1", name: "Driver" }],
			),
		).toEqual([
			{ club: "2i", teeShots: 2, known: 2, hit: 1, share: 0.5 },
			{ club: "5w", teeShots: 1, known: 1, hit: 1, share: 1 },
		]);
	});
	it("keeps two bag clubs of one name apart, and an older row under the bag's name (APP-2344)", () => {
		const bag = [
			{ _id: "c1", name: "3 Wood" },
			{ _id: "c2", name: "Hybrid" },
			{ _id: "c3", name: "Hybrid" },
		];
		expect(
			teeClubFairways(
				[
					// An older row first: the bag's spelling still names the row.
					{ par: 4, teeClub: "3 wood", fir: true },
					{ par: 4, teeClub: "3w", teeClubId: "c1", fir: false },
					{ par: 4, teeClub: "Hybrid", teeClubId: "c2", fir: true },
					{ par: 4, teeClub: "Hybrid", teeClubId: "c3", fir: true },
					// Two clubs have this name: grouped by name, apart from both.
					{ par: 4, teeClub: "hybrid", fir: false },
				],
				bag,
			),
		).toEqual([
			{
				key: "id:c1",
				club: "3 Wood",
				teeShots: 2,
				known: 2,
				hit: 1,
				share: 0.5,
			},
			{
				key: "name:hybrid",
				club: "hybrid",
				teeShots: 1,
				known: 1,
				hit: 0,
				share: 0,
			},
			{ key: "id:c2", club: "Hybrid", teeShots: 1, known: 1, hit: 1, share: 1 },
			{ key: "id:c3", club: "Hybrid", teeShots: 1, known: 1, hit: 1, share: 1 },
		]);
	});
});

describe("usualTeeClub (APP-1320)", () => {
	it("picks the club used most, a tie going to the one used last", () => {
		expect(
			usualTeeClub([
				{ club: "Driver", at: 1 },
				{ club: "3w", at: 2 },
				{ club: "Driver", at: 3 },
			]),
		).toBe("Driver");
		expect(
			usualTeeClub([
				{ club: "Driver", at: 1 },
				{ club: "3w", at: 2 },
			]),
		).toBe("3w");
		expect(usualTeeClub([])).toBeNull();
	});
});
