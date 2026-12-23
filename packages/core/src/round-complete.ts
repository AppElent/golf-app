/**
 * What the Round complete screen adds to a finished round (APP-1250): the
 * personal bests it set, how the would-be index moves, and the qualifying
 * card's list in the order GOLF.NL asks for the scores.
 */
import {
	countingDifferentials,
	WHS_WINDOW,
	wouldBeFromHistory,
} from "./handicap";

/** The most personal bests Round complete shows. */
export const MAX_PERSONAL_BESTS = 3;

/** One hole of a round, as personal bests compare it. */
export interface BestHole {
	/** The course's own hole ref, so the same hole matches across rounds. */
	ref: string;
	par: number;
	/** `null` for a hole without a score or picked up. */
	strokes: number | null;
	/** Whether the hole has a result, a pick-up included: a hole the round
	 *  stopped before is not a visit. Missing counts as played. */
	played?: boolean;
	putts?: number;
}

/** A finished round played with the owner's own ball. */
export interface BestRound {
	courseId: string;
	teeId: string;
	holes: readonly BestHole[];
}

export type PersonalBest =
	| { kind: "bestEver"; holeCount: 9 | 18; strokes: number; previous: number }
	| { kind: "bestOnTee"; strokes: number; previous: number }
	| { kind: "firstEagle"; ref: string }
	| { kind: "fewestPutts"; putts: number; previous: number }
	| { kind: "firstBirdieOnHole"; ref: string };

/** Gross strokes when every hole has a score; else null. */
function wholeGross(round: BestRound): number | null {
	if (round.holes.length === 0) return null;
	let total = 0;
	for (const hole of round.holes) {
		if (hole.strokes === null) return null;
		total += hole.strokes;
	}
	return total;
}

/** Putts when every hole has a score and its putts; else null. */
function wholePutts(round: BestRound): number | null {
	if (wholeGross(round) === null) return null;
	let total = 0;
	for (const hole of round.holes) {
		if (hole.putts === undefined) return null;
		total += hole.putts;
	}
	return total;
}

const holeKey = (courseId: string, ref: string) => `${courseId}\u0000${ref}`;

function lowest(values: (number | null)[]): number | null {
	const known = values.filter((v): v is number => v !== null);
	return known.length > 0 ? Math.min(...known) : null;
}

/**
 * The personal bests `round` set against every earlier round of the owner's
 * (`previous`, in any order), most telling first, at most
 * `MAX_PERSONAL_BESTS`. The caller leaves out simulated and team rounds.
 * A best needs something to beat: a first round on a course, or a first
 * round of 18 holes, sets none.
 *
 * - best 9 or 18 ever: the lowest gross of a complete round of that length;
 * - best on this course and tee: the lowest gross of a complete round with
 *   the same holes from the same tee;
 * - first eagle: the first hole two or more under par, ever;
 * - fewest putts: complete rounds of the same length with putts on every hole;
 * - first birdie on a hole played before, one per hole.
 */
export function personalBests(
	round: BestRound,
	previous: readonly BestRound[],
): PersonalBest[] {
	const bests: PersonalBest[] = [];
	const count = round.holes.length;
	const gross = wholeGross(round);
	const sameLength = previous.filter((r) => r.holes.length === count);

	if (gross !== null && (count === 9 || count === 18)) {
		const before = lowest(sameLength.map(wholeGross));
		if (before !== null && gross < before) {
			bests.push({
				kind: "bestEver",
				holeCount: count,
				strokes: gross,
				previous: before,
			});
		}
	}

	if (gross !== null) {
		const refs = round.holes.map((h) => h.ref).join(" ");
		const before = lowest(
			previous
				.filter(
					(r) =>
						r.courseId === round.courseId &&
						r.teeId === round.teeId &&
						r.holes.map((h) => h.ref).join(" ") === refs,
				)
				.map(wholeGross),
		);
		// The same round can't be the best ever and the best here twice over.
		if (before !== null && gross < before && bests.length === 0) {
			bests.push({ kind: "bestOnTee", strokes: gross, previous: before });
		}
	}

	const eagle = round.holes.find(
		(h) => h.strokes !== null && h.strokes - h.par <= -2,
	);
	const eagledBefore = previous.some((r) =>
		r.holes.some((h) => h.strokes !== null && h.strokes - h.par <= -2),
	);
	if (eagle && !eagledBefore)
		bests.push({ kind: "firstEagle", ref: eagle.ref });

	const putts = wholePutts(round);
	if (putts !== null) {
		const before = lowest(sameLength.map(wholePutts));
		if (before !== null && putts < before) {
			bests.push({ kind: "fewestPutts", putts, previous: before });
		}
	}

	const played = new Set<string>();
	const birdied = new Set<string>();
	for (const r of previous) {
		for (const h of r.holes) {
			if (h.played === false) continue;
			const key = holeKey(r.courseId, h.ref);
			played.add(key);
			if (h.strokes !== null && h.strokes - h.par <= -1) birdied.add(key);
		}
	}
	const seen = new Set<string>();
	for (const h of round.holes) {
		const key = holeKey(round.courseId, h.ref);
		if (
			h.strokes !== null &&
			h.strokes - h.par === -1 &&
			played.has(key) &&
			!birdied.has(key) &&
			!seen.has(key)
		) {
			seen.add(key);
			bests.push({ kind: "firstBirdieOnHole", ref: h.ref });
		}
	}

	return bests.slice(0, MAX_PERSONAL_BESTS);
}

/**
 * The would-be index before and after a round, from `rounds.history` rows
 * (newest first, with at least `WHS_WINDOW + 1` rows where there are that
 * many), and whether the round's differential is among those that count.
 * Each index reads the last `WHS_WINDOW` finished rounds, rounds without a
 * differential included, as Stats does (`differentialTrend`). `null` when
 * the round has no differential or is not in the rows.
 */
export function indexChange(
	rows: ReadonlyArray<{ _id: string; differential: number | null }>,
	roundId: string,
): { before: number | null; after: number | null; counts: boolean } | null {
	const at = rows.findIndex((r) => r._id === roundId);
	if (at === -1 || rows[at].differential === null) return null;
	const window = rows.slice(at, at + WHS_WINDOW);
	const upTo = window
		.map((r) => r.differential)
		.filter((d): d is number => d !== null)
		.reverse();
	return {
		before: wouldBeFromHistory(rows.slice(at + 1, at + 1 + WHS_WINDOW)).index,
		after: wouldBeFromHistory(window).index,
		// The round is the newest of `upTo`, so its position is the last.
		counts: countingDifferentials(upTo).includes(upTo.length - 1),
	};
}

/** Whether a round can be a qualifying round: 9 or 18 holes, a rated tee,
 *  a format the owner plays with their own ball, and not a simulation. */
export function canQualify(round: {
	holeCount: number;
	rated: boolean;
	ownBall: boolean;
	simulated: boolean;
}): boolean {
	return (
		(round.holeCount === 9 || round.holeCount === 18) &&
		round.rated &&
		round.ownBall &&
		!round.simulated
	);
}

/** The longest marker name a qualifying round keeps. */
export const MARKER_NAME_MAX = 60;

/** The marker's name to store, or null when it is empty or too long. */
export function cleanMarker(name: string): string | null {
	const text = name.trim().replace(/\s+/g, " ");
	return text.length > 0 && text.length <= MARKER_NAME_MAX ? text : null;
}

/** One line of the qualifying list: the hole and the owner's strokes. */
export interface QualifyingLine {
	/** Unique within the list, also when a loop is played twice. */
	key: string;
	/** The hole's own number as the card prints it ("10" for hole 10). */
	hole: string;
	/** 2 for a hole's second time round in a loop played twice; else 1. */
	pass: 1 | 2;
	par: number;
	/** `null` for a hole picked up or not played. */
	strokes: number | null;
	/** A hole the round stopped before: no result at all. */
	unplayed: boolean;
}

/**
 * The owner's strokes in the order GOLF.NL's scorecard asks for them: the
 * round's holes in card order (hole 1 first, whatever hole play started on,
 * as the card lists them), a loop played twice once and then again.
 * `label` turns a hole ref into its printed number.
 */
export function qualifyingLines(
	holes: ReadonlyArray<{ ref: string; par: number }>,
	scores: ReadonlyArray<{ strokes: number | null; played: boolean }>,
	label: (ref: string) => string,
): QualifyingLine[] {
	const seen = new Set<string>();
	return holes.map((hole, i) => {
		const pass = seen.has(hole.ref) ? 2 : 1;
		seen.add(hole.ref);
		const score = scores[i];
		return {
			key: `${i}`,
			hole: label(hole.ref),
			pass,
			par: hole.par,
			strokes: score?.strokes ?? null,
			unplayed: !score?.played,
		};
	});
}
