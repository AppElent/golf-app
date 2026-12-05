import { describe, expect, it } from "vitest";
import type { OwnerRoundStats } from "./round";
import { aggregateStats, type RoundStatInput, statSamples } from "./stats";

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
