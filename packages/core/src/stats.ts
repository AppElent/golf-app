import { WHS_WINDOW } from "./handicap";
import {
	chosenTeeClub,
	countedStrokes,
	type HoleScore,
	hasFairway,
	hasResult,
	hasTeeClub,
	OWNER_INDEX,
	type OwnerRoundStats,
	scoreAt,
} from "./round";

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

/** One of the owner's rounds, for averages per hole. */
export interface PlayedRound {
	/** The round's own holes, in its card order. */
	holes: ReadonlyArray<{ ref: string; par: number }>;
	scores: ReadonlyArray<HoleScore>;
}

/** The owner's averages on one hole; null where nothing was recorded. */
export interface HoleAverage {
	/** Hole on the course card, the same in every round there. */
	ref: string;
	strokes: number | null;
	putts: number | null;
	/** Share of fairways hit, 0 to 1; always null on a par 3. */
	firPct: number | null;
	girPct: number | null;
}

export interface HoleAverages {
	/** Rounds with at least one recorded result: the sample behind `holes`. */
	rounds: number;
	/** Only holes with something to show. */
	holes: HoleAverage[];
}

/**
 * The owner's averages per hole over rounds on one course. Holes are matched by
 * `ref`, so a back nine and a full round pool the same hole. Each stat counts
 * as in `ownerRoundStats`: a picked-up hole has no strokes or putts, but its
 * tee shot still counts.
 */
export function holeAverages(rounds: ReadonlyArray<PlayedRound>): HoleAverages {
	const tallies = new Map<string, HoleTally>();
	let counted = 0;
	for (const { holes, scores } of rounds) {
		let recorded = false;
		holes.forEach(({ ref, par }, holeIndex) => {
			const s = scoreAt(scores, holeIndex, OWNER_INDEX);
			if (!hasResult(s)) return;
			const strokes = countedStrokes(s);
			const putts = s?.nr ? undefined : s?.putts;
			const fir = hasFairway(par) ? s?.fir : undefined;
			const gir = s?.gir;
			if (strokes === null && [putts, fir, gir].every((x) => x === undefined))
				return;
			recorded = true;
			const tally = tallies.get(ref) ?? {
				strokes: [],
				putts: [],
				fir: [],
				gir: [],
			};
			tallies.set(ref, tally);
			if (strokes !== null) tally.strokes.push(strokes);
			if (putts !== undefined) tally.putts.push(putts);
			if (fir !== undefined) tally.fir.push(fir ? 1 : 0);
			if (gir !== undefined) tally.gir.push(gir ? 1 : 0);
		});
		if (recorded) counted += 1;
	}
	return {
		rounds: counted,
		holes: [...tallies].map(([ref, tally]) => ({
			ref,
			strokes: mean(tally.strokes),
			putts: mean(tally.putts),
			firPct: mean(tally.fir),
			girPct: mean(tally.gir),
		})),
	};
}

type HoleTally = Record<"strokes" | "putts" | "fir" | "gir", number[]>;

const mean = (values: readonly number[]): number | null =>
	ratio(
		values.reduce((t, n) => t + n, 0),
		values.length,
	);

export const periods = ["recent", "year", "rolling", "all"] as const;
export type StatsPeriod = (typeof periods)[number];

/** Newest first. A course selection gets its own last 20 rounds. */
export function filterRounds<T extends { courseId: string; startedAt: number }>(
	rounds: readonly T[],
	period: StatsPeriod,
	courseId: string | null,
	today: Date,
) {
	const year = today.getFullYear(),
		month = today.getMonth();
	const rolling = new Date(
		year - 1,
		month,
		Math.min(today.getDate(), new Date(year - 1, month + 1, 0).getDate()),
	);
	const from =
		period === "year"
			? new Date(year, 0, 1).getTime()
			: period === "rolling"
				? rolling.getTime()
				: -Infinity;
	const selected = rounds.filter(
		(r) => (!courseId || r.courseId === courseId) && r.startedAt >= from,
	);
	return period === "recent" ? selected.slice(0, WHS_WINDOW) : selected;
}

export function recoveryStats(
	holes: readonly ({ par: number; strokes: number | null } & Pick<
		HoleScore,
		"gir" | "girMiss" | "bunker"
	>)[],
) {
	const counts = { short: 0, long: 0, left: 0, right: 0 };
	let known = 0,
		misses = 0;
	const scrambling = { made: 0, of: 0 },
		sand = { made: 0, of: 0 };
	for (const h of holes) {
		if (h.gir === false) {
			misses++;
			if (h.girMiss) {
				counts[h.girMiss]++;
				known++;
			}
		}
		if (h.strokes === null || h.par <= 0) continue;
		const saved = Number(h.strokes <= h.par);
		if (h.gir === false) {
			scrambling.of++;
			scrambling.made += saved;
		}
		if (h.bunker) {
			sand.of++;
			sand.made += saved;
		}
	}
	const rate = (sample: typeof sand) => ({
		...sample,
		share: ratio(sample.made, sample.of),
	});
	return {
		scrambling: rate(scrambling),
		sand: rate(sand),
		known,
		unknown: misses - known,
		shares: {
			short: ratio(counts.short, known),
			long: ratio(counts.long, known),
			left: ratio(counts.left, known),
			right: ratio(counts.right, known),
		},
	};
}

/** Fairways hit off the tee with one club (APP-1320). */
export interface TeeClubFairways {
	/** Stable per row: the bag club's id, else the name (APP-2344). */
	key: string;
	club: string;
	/** Par 4 and 5 holes with this club named off the tee. */
	teeShots: number;
	/** Of those, the ones with a recorded fairway result. */
	known: number;
	hit: number;
	/** hit / known; null without a recorded result. */
	share: number | null;
}

/**
 * The bag club a saved tee club is, for grouping (APP-2344): the club of its
 * id while that is still in the bag, else the only bag club with its name
 * (ignoring case and surrounding spaces). undefined for a club gone from
 * the bag, a name no club has, or one two clubs share.
 */
export function bagClubOf<C extends { _id: string; name: string }>(
	saved: { name: string; id?: string },
	bag: readonly C[],
): C | undefined {
	const byId = bag.find((club) => club._id === saved.id);
	if (byId) return byId;
	const key = saved.name.trim().toLowerCase();
	const named = bag.filter((club) => club.name.trim().toLowerCase() === key);
	return named.length === 1 ? named[0] : undefined;
}

/**
 * Fairways per tee club over the owner's par 4 and 5 holes, most used first.
 * A tee shot without a recorded result counts as a tee shot only, never as a
 * miss. Only clubs the golfer chose count: the sheet's untouched starting
 * club does not, an older row without that mark does (APP-2344). A club of
 * the bag (see `bagClubOf`) is one row under its current name, so a rename
 * keeps one row; any other groups by its saved name, ignoring case and
 * surrounding spaces.
 */
export function teeClubFairways(
	holes: readonly ({ par: number } & Pick<
		HoleScore,
		"fir" | "teeClub" | "teeClubId" | "teeClubDefault"
	>)[],
	bag: readonly { _id: string; name: string }[] = [],
): TeeClubFairways[] {
	const byClub = new Map<string, TeeClubFairways>();
	for (const h of holes) {
		const saved = chosenTeeClub(h);
		if (!saved || !hasTeeClub(h.par)) continue;
		const club = bagClubOf({ name: saved, id: h.teeClubId }, bag);
		const key = club ? `id:${club._id}` : `name:${saved.toLowerCase()}`;
		const row = byClub.get(key) ?? {
			key,
			club: club?.name.trim() || saved,
			teeShots: 0,
			known: 0,
			hit: 0,
			share: null,
		};
		row.teeShots++;
		if (h.fir !== undefined) {
			row.known++;
			if (h.fir) row.hit++;
		}
		byClub.set(key, row);
	}
	return [...byClub.values()]
		.map((row) => ({ ...row, share: ratio(row.hit, row.known) }))
		.sort((a, b) => b.teeShots - a.teeShots || a.club.localeCompare(b.club));
}

/**
 * The club the owner takes off the tee most, from their tee clubs with the
 * time each was played; a tie goes to the one played last. null without any.
 */
export function usualTeeClub(
	teeShots: readonly { club: string; at: number }[],
): string | null {
	const byClub = new Map<string, { club: string; count: number; at: number }>();
	for (const { club, at } of teeShots) {
		const name = club.trim();
		if (!name) continue;
		const key = name.toLowerCase();
		const row = byClub.get(key);
		if (!row) byClub.set(key, { club: name, count: 1, at });
		else {
			row.count++;
			if (at > row.at) Object.assign(row, { club: name, at });
		}
	}
	let best: { club: string; count: number; at: number } | null = null;
	for (const row of byClub.values()) {
		if (
			!best ||
			row.count > best.count ||
			(row.count === best.count && row.at > best.at)
		)
			best = row;
	}
	return best?.club ?? null;
}
