import type { OwnerRoundStats } from "./round";

export interface RoundStatInput {
	holeCount: number;
	owner: OwnerRoundStats;
}

export interface AggregateStats {
	rounds: number;
	avgScore: number | null; // mean strokes over 18-hole rounds
	avgVsPar: number | null; // mean vs par over 18-hole rounds
	avgScore9: number | null; // the same over 9-hole rounds
	avgVsPar9: number | null;
	puttsPer18: number | null; // pooled putts/hole × 18
	firPct: number | null; // pooled fairways hit
	/** Share of the missed fairways with a known side that went left; the rest went right. */
	firMissLeftPct: number | null;
	girPct: number | null; // pooled greens in regulation
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

const ratio = (made: number, total: number): number | null =>
	total > 0 ? made / total : null;

/**
 * The rounds an average may use: those in which the owner scored at least one
 * hole. A finished round with no owner score would average in as a 0.
 */
const scoredRounds = (rounds: ReadonlyArray<RoundStatInput>) =>
	rounds.filter((r) => r.owner.strokes > 0);

export function aggregateStats(
	rounds: ReadonlyArray<RoundStatInput>,
): AggregateStats {
	const counted = scoredRounds(rounds);
	const mean = (holes: number, pick: (r: OwnerRoundStats) => number) => {
		const of = counted.filter((r) => r.holeCount === holes);
		return of.length > 0
			? round1(of.reduce((t, r) => t + pick(r.owner), 0) / of.length)
			: null;
	};

	const puttHoles = counted.reduce((t, r) => t + r.owner.holesWithPutts, 0);
	const puttTotal = counted.reduce((t, r) => t + (r.owner.putts ?? 0), 0);
	const puttsPer18 =
		puttHoles > 0 ? round1((puttTotal / puttHoles) * 18) : null;

	const missLeft = counted.reduce((t, r) => t + r.owner.firMissLeft, 0);
	const missRight = counted.reduce((t, r) => t + r.owner.firMissRight, 0);

	return {
		rounds: rounds.length,
		avgScore: mean(18, (r) => r.strokes),
		avgVsPar: mean(18, (r) => r.vsPar),
		avgScore9: mean(9, (r) => r.strokes),
		avgVsPar9: mean(9, (r) => r.vsPar),
		puttsPer18,
		firPct: ratio(
			counted.reduce((t, r) => t + r.owner.firMade, 0),
			counted.reduce((t, r) => t + r.owner.firEligible, 0),
		),
		firMissLeftPct: ratio(missLeft, missLeft + missRight),
		girPct: ratio(
			counted.reduce((t, r) => t + r.owner.girMade, 0),
			counted.reduce((t, r) => t + r.owner.girHoles, 0),
		),
	};
}

/** The rounds and holes an average rests on. */
export interface Sample {
	rounds: number;
	holes: number;
}

/** What each `aggregateStats` value is based on, for showing it beside the value. */
export interface StatSamples {
	/** Scored 18-hole rounds behind `avgScore` and `avgVsPar`. */
	score18: Sample;
	/** Scored 9-hole rounds behind `avgScore9` and `avgVsPar9`. */
	score9: Sample;
	/** Rounds and holes with recorded putts behind `puttsPer18`. */
	putts: Sample & {
		/** Every hole behind the per-18 value is from a 9-hole round. */
		nineOnly: boolean;
	};
	/** Fairways hit of the fairways with a recorded result. */
	fir: { made: number; of: number };
	/** Greens in regulation of the greens with a recorded result. */
	gir: { made: number; of: number };
}

export function statSamples(
	rounds: ReadonlyArray<RoundStatInput>,
): StatSamples {
	const counted = scoredRounds(rounds);
	const sum = (
		of: ReadonlyArray<RoundStatInput>,
		pick: (r: RoundStatInput) => number,
	) => of.reduce((t, r) => t + pick(r), 0);
	const ofLength = (holes: number): Sample => {
		const of = counted.filter((r) => r.holeCount === holes);
		return { rounds: of.length, holes: sum(of, (r) => r.holeCount) };
	};
	const putted = counted.filter((r) => r.owner.holesWithPutts > 0);
	return {
		score18: ofLength(18),
		score9: ofLength(9),
		putts: {
			rounds: putted.length,
			holes: sum(putted, (r) => r.owner.holesWithPutts),
			nineOnly: putted.length > 0 && putted.every((r) => r.holeCount <= 9),
		},
		fir: {
			made: sum(counted, (r) => r.owner.firMade),
			of: sum(counted, (r) => r.owner.firEligible),
		},
		gir: {
			made: sum(counted, (r) => r.owner.girMade),
			of: sum(counted, (r) => r.owner.girHoles),
		},
	};
}
