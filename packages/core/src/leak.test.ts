import { describe, expect, it } from "vitest";
import {
	analyseLeak,
	bestRounds,
	costliestHoles,
	holeCost,
	LEAK_CATEGORIES,
	type LeakHole,
	type LeakRound,
	leakTrend,
	roundLeak,
	roundTally,
} from "./leak";

/** 18 holes: pars 4,4,3,5 repeating; every hole a par with 2 putts. */
const PARS = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4];

function clean(par: number, ref: string): LeakHole {
	return {
		ref,
		par,
		strokes: par,
		putts: 2,
		penalties: 0,
		gir: true,
		...(par > 3 ? { fir: true } : {}),
	};
}

let nextId = 0;
function round(
	overrides: Partial<LeakRound> & {
		holeCount?: number;
		edit?: (holes: LeakHole[]) => void;
	} = {},
): LeakRound {
	const { holeCount = 18, edit, ...rest } = overrides;
	const holes = PARS.slice(0, holeCount).map((par, i) =>
		clean(par, String(i + 1)),
	);
	edit?.(holes);
	nextId += 1;
	return {
		id: `r${nextId}`,
		startedAt: nextId,
		courseId: "c1",
		courseName: "De Pan",
		differential: 20,
		holes,
		...rest,
	};
}

/** Five clean best rounds plus `worse` rounds with a higher differential. */
function window(worse: LeakRound[]): LeakRound[] {
	const best = Array.from({ length: 5 }, () => round({ differential: 10 }));
	return [...best, ...worse];
}

describe("holeCost per category", () => {
	const hole = (h: Partial<LeakHole>): LeakHole => ({ ...clean(4, "1"), ...h });

	it("3-putts cost the putts beyond 2, and a pick-up has no putting result", () => {
		expect(holeCost("threePutts", hole({ putts: 3 }))).toEqual({
			events: 1,
			cost: 1,
		});
		expect(holeCost("threePutts", hole({ putts: 4 }))).toEqual({
			events: 1,
			cost: 2,
		});
		expect(holeCost("threePutts", hole({ putts: 2 }))).toEqual({
			events: 0,
			cost: 0,
		});
		expect(holeCost("threePutts", hole({ putts: undefined }))).toBeNull();
		expect(holeCost("threePutts", hole({ nr: true, putts: 3 }))).toBeNull();
	});

	it("penalties cost their strokes", () => {
		expect(holeCost("penalties", hole({ penalties: 2 }))).toEqual({
			events: 2,
			cost: 2,
		});
		expect(holeCost("penalties", hole({ penalties: undefined }))).toBeNull();
		expect(
			holeCost("penalties", hole({ strokes: undefined, penalties: 1 })),
		).toBeNull();
	});

	it("double bogey or worse costs the strokes beyond bogey, by par type", () => {
		expect(holeCost("doubleBogeyPar4", hole({ strokes: 7 }))).toEqual({
			events: 1,
			cost: 2,
		});
		expect(holeCost("doubleBogeyPar4", hole({ strokes: 5 }))).toEqual({
			events: 0,
			cost: 0,
		});
		// Another par type: a hole of the round, never an event.
		expect(holeCost("doubleBogeyPar3", hole({ strokes: 8 }))).toEqual({
			events: 0,
			cost: 0,
		});
		expect(
			holeCost("doubleBogeyPar5", {
				...clean(5, "1"),
				strokes: undefined,
				nr: true,
			}),
		).toEqual({ events: 1, cost: 1 });
		expect(
			holeCost("doubleBogeyPar4", hole({ strokes: undefined })),
		).toBeNull();
	});

	it("a missed green counts when the regulation approach came from within 100 m", () => {
		// Par 4: the approach is the second marked shot.
		expect(
			holeCost(
				"greenInside100",
				hole({ gir: false, shotMeters: [380, 90, 12] }),
			),
		).toEqual({ events: 1, cost: 1 });
		expect(
			holeCost(
				"greenInside100",
				hole({ gir: false, shotMeters: [380, 150, 20] }),
			),
		).toEqual({ events: 0, cost: 0 });
		expect(
			holeCost("greenInside100", hole({ gir: true, shotMeters: [380, 90] })),
		).toEqual({ events: 0, cost: 0 });
		// Par 3: the tee shot is the approach.
		expect(
			holeCost("greenInside100", {
				...clean(3, "1"),
				gir: false,
				shotMeters: [95, 8],
			}),
		).toEqual({ events: 1, cost: 1 });
		// Only the tee shot marked on a par 4: the approach is that shot.
		expect(
			holeCost("greenInside100", hole({ gir: false, shotMeters: [360] })),
		).toEqual({ events: 0, cost: 0 });
		expect(holeCost("greenInside100", hole({ gir: false }))).toBeNull();
		expect(
			holeCost(
				"greenInside100",
				hole({ gir: undefined, shotMeters: [380, 90] }),
			),
		).toBeNull();
	});

	it("fairway misses count per side, and a par 3 is a hole without a miss", () => {
		const left = hole({ fir: false, firMiss: "left" });
		expect(holeCost("fairwayLeft", left)).toEqual({ events: 1, cost: 1 });
		expect(holeCost("fairwayRight", left)).toEqual({ events: 0, cost: 0 });
		expect(
			holeCost("fairwayRight", hole({ fir: false, firMiss: "right" })),
		).toEqual({ events: 1, cost: 1 });
		// An older miss without a side is neither.
		expect(holeCost("fairwayLeft", hole({ fir: false }))).toEqual({
			events: 0,
			cost: 0,
		});
		expect(holeCost("fairwayLeft", clean(3, "1"))).toEqual({
			events: 0,
			cost: 0,
		});
		expect(holeCost("fairwayLeft", hole({ fir: undefined }))).toBeNull();
	});
});

describe("roundTally", () => {
	it("skips a round that never recorded the field", () => {
		const noPutts = round({
			edit: (holes) => {
				for (const h of holes) h.putts = undefined;
			},
		});
		expect(roundTally("threePutts", noPutts)).toBeNull();
		expect(roundTally("doubleBogeyPar4", noPutts)).not.toBeNull();
	});

	it("needs a recorded fairway, not only par 3s, to count fairway misses", () => {
		const noFairways = round({
			edit: (holes) => {
				for (const h of holes) h.fir = undefined;
			},
		});
		expect(roundTally("fairwayLeft", noFairways)).toBeNull();
		const tally = roundTally("fairwayLeft", round());
		expect(tally).toEqual({ holes: 18, events: 0, cost: 0 });
	});
});

describe("bestRounds", () => {
	it("takes the 5 lowest differentials, rounds without one after them", () => {
		const rounds = [12, null, 8, 15, 9, 30, 11].map((differential) =>
			round({ differential }),
		);
		expect(bestRounds(rounds).map((r) => r.differential)).toEqual([
			8, 9, 11, 12, 15,
		]);
		const few = [null, 9, null].map((differential, i) =>
			round({
				differential,
				edit: (holes) => {
					holes[0].strokes = (holes[0].strokes ?? 0) + i;
				},
			}),
		);
		expect(bestRounds(few).map((r) => r.id)).toEqual([
			few[1].id,
			few[0].id,
			few[2].id,
		]);
	});
});

describe("analyseLeak", () => {
	it("has nothing to say under 5 finished rounds", () => {
		expect(analyseLeak([round(), round(), round(), round()])).toBeNull();
		expect(
			analyseLeak([round(), round(), round(), round(), round()]),
		).not.toBeNull();
	});

	it("names the category with the largest gap in strokes per 18", () => {
		// 5 rounds each with three 3-putts (3 strokes) and one penalty.
		const worse = Array.from({ length: 5 }, () =>
			round({
				edit: (holes) => {
					for (const i of [0, 1, 4]) holes[i].putts = 3;
					holes[2].penalties = 1;
				},
			}),
		);
		const analysis = analyseLeak(window(worse));
		expect(analysis?.leak?.category).toBe("threePutts");
		// Window of 10 rounds: 15 three-putts over 180 holes = 1.5 per 18.
		expect(analysis?.leak?.rate).toBeCloseTo(1.5);
		expect(analysis?.leak?.baseline).toBe(0);
		expect(analysis?.leak?.gap).toBeCloseTo(1.5);
		expect(analysis?.categories.map((c) => c.category).slice(0, 2)).toEqual([
			"threePutts",
			"penalties",
		]);
	});

	it("weighs a 4-putt as two strokes", () => {
		const worse = Array.from({ length: 5 }, () =>
			round({
				edit: (holes) => {
					holes[0].putts = 4;
					holes[1].fir = false;
					holes[1].firMiss = "left";
				},
			}),
		);
		const leak = analyseLeak(window(worse))?.leak;
		expect(leak?.category).toBe("threePutts");
		expect(leak?.rate).toBeCloseTo(0.5);
		expect(leak?.gap).toBeCloseTo(1);
	});

	it("breaks a tie on the fixed category order", () => {
		// One 3-putt and one penalty per worse round: the same gap.
		const worse = Array.from({ length: 5 }, () =>
			round({
				edit: (holes) => {
					holes[0].putts = 3;
					holes[1].penalties = 1;
				},
			}),
		);
		const analysis = analyseLeak(window(worse));
		expect(analysis?.categories[0].gap).toBeCloseTo(
			analysis?.categories[1].gap ?? 0,
		);
		expect(analysis?.leak?.category).toBe("threePutts");
		expect(LEAK_CATEGORIES.indexOf("threePutts")).toBeLessThan(
			LEAK_CATEGORIES.indexOf("penalties"),
		);
	});

	it("says no clear leak below half a stroke per 18", () => {
		// 9 penalties over 10 rounds of 18 holes: 0.9 per 18 against 0 → leak.
		// 4 of them: 0.4 per 18 → no clear leak.
		const withPenalties = (n: number) =>
			window(
				Array.from({ length: 5 }, (_, i) =>
					round({
						edit: (holes) => {
							holes[0].penalties = i < n ? 1 : 0;
						},
					}),
				),
			);
		expect(analyseLeak(withPenalties(4))?.leak).toBeNull();
		const at = analyseLeak(
			window(
				Array.from({ length: 5 }, () =>
					round({
						edit: (holes) => {
							// 5 penalties over 180 holes = exactly 0.5 per 18.
							holes[0].penalties = 1;
						},
					}),
				),
			),
		);
		expect(at?.leak?.gap).toBeCloseTo(0.5);
		expect(at?.leak?.category).toBe("penalties");
		expect(analyseLeak(withPenalties(4))?.categories[0].category).toBe(
			"penalties",
		);
	});

	it("scales 9- and 18-hole rounds to 18 holes", () => {
		// A 9-hole round with one 3-putt is the same rate as an 18 with two.
		const nine = round({
			holeCount: 9,
			edit: (holes) => {
				holes[0].putts = 3;
			},
		});
		const eighteen = round({
			edit: (holes) => {
				holes[0].putts = 3;
				holes[1].putts = 3;
			},
		});
		expect(roundTally("threePutts", nine)).toEqual({
			holes: 9,
			events: 1,
			cost: 1,
		});
		const analysis = analyseLeak(window([nine, eighteen]));
		if (!analysis) throw new Error("no analysis");
		// 3 three-putts over 9 + 18 + 5 × 18 holes = 117.
		expect(analysis?.categories[0].category).toBe("threePutts");
		expect(analysis?.categories[0].rate).toBeCloseTo((3 / 117) * 18);
		expect(leakTrend("threePutts", analysis).slice(0, 2)).toEqual([
			{ roundId: nine.id, rate: 2, best: false },
			{ roundId: eighteen.id, rate: 2, best: false },
		]);
	});

	it("leaves a category out when its rounds never recorded the field", () => {
		const noPutts = (r: LeakRound) => {
			for (const h of r.holes) h.putts = undefined;
			return r;
		};
		const rounds = window(Array.from({ length: 5 }, () => round())).map(
			noPutts,
		);
		const analysis = analyseLeak(rounds);
		expect(analysis?.categories.some((c) => c.category === "threePutts")).toBe(
			false,
		);
		// Marked shots: none anywhere, so no approach category either.
		expect(
			analysis?.categories.some((c) => c.category === "greenInside100"),
		).toBe(false);
	});

	it("counts only rounds that recorded the field", () => {
		// The 3-putts come from the one worse round with putts; the others
		// recorded none and don't dilute its rate.
		const worse = [
			round({
				edit: (holes) => {
					holes[0].putts = 3;
					holes[1].putts = 3;
				},
			}),
			...Array.from({ length: 4 }, () =>
				round({
					edit: (holes) => {
						for (const h of holes) h.putts = undefined;
					},
				}),
			),
		];
		const c = analyseLeak(window(worse))?.categories.find(
			(x) => x.category === "threePutts",
		);
		expect(c?.rounds).toBe(6);
		expect(c?.rate).toBeCloseTo((2 / 108) * 18);
	});

	it("looks at the last 20 rounds only", () => {
		const old = Array.from({ length: 5 }, () =>
			round({
				edit: (holes) => {
					for (const h of holes) h.putts = 3;
				},
			}),
		);
		const recent = Array.from({ length: 20 }, () => round());
		const analysis = analyseLeak([...old, ...recent]);
		expect(analysis?.rounds).toHaveLength(20);
		expect(analysis?.leak).toBeNull();
	});
});

describe("roundLeak", () => {
	it("applies the rule to one round against the best rounds", () => {
		const rounds = window(Array.from({ length: 5 }, () => round()));
		const analysis = analyseLeak(rounds);
		if (!analysis) throw new Error("no analysis");
		const bad = round({
			edit: (holes) => {
				for (const i of [0, 1, 4]) holes[i].putts = 3;
			},
		});
		expect(roundLeak(bad, analysis)).toEqual({
			category: "threePutts",
			events: 3,
			baseline: 0,
			gap: 3,
		});
		expect(roundLeak(round(), analysis)).toBeNull();
	});
});

describe("costliestHoles", () => {
	it("ranks the holes where the category cost most", () => {
		const worse = [
			round({
				edit: (holes) => {
					holes[6].putts = 4;
					holes[0].putts = 3;
				},
			}),
			round({
				edit: (holes) => {
					holes[0].putts = 3;
					holes[2].putts = 3;
				},
			}),
			round({ courseId: "c2", courseName: "Spaarnwoude" }),
		];
		const analysis = analyseLeak(window(worse));
		if (!analysis) throw new Error("no analysis");
		const holes = costliestHoles("threePutts", analysis);
		expect(holes.map((h) => [h.ref, h.events, h.cost, h.played])).toEqual([
			["1", 2, 2, 7],
			["7", 1, 2, 7],
			["3", 1, 1, 7],
		]);
		expect(costliestHoles("penalties", analysis)).toEqual([]);
	});
});
