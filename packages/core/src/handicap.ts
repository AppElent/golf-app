import { strokesPerHole } from "./scoring";

/** WHS counts a player's most recent 20 rounds. */
export const WHS_WINDOW = 20;

/** Finished rounds an index line over the last 20 needs: its oldest value looks
 *  back over a window of its own. */
export const TREND_ROUNDS = 2 * WHS_WINDOW - 1;

/** WHS gives a first index once there are 3 differentials. */
export const MIN_DIFFERENTIALS = 3;

/** `value` is null for blank text, which is valid: it means "no index". */
export type ParsedHandicapIndex =
	{ valid: true; value: number | null } | { valid: false; value: null };

/**
 * A WHS index as it is printed on a card: "18,4", "18.4", or "+1.2" for a plus
 * handicap, stored negative as WHS does. A separator with no digit after it
 * ("18,") is an index still being typed.
 */
export function parseHandicapIndex(text: string): ParsedHandicapIndex {
	const trimmed = text.trim().replace(",", ".");
	if (trimmed === "") return { valid: true, value: null };
	if (!/^[+-]?(\d{1,2}(\.\d?)?|\.\d)$/.test(trimmed)) {
		return { valid: false, value: null };
	}
	const magnitude = Number(trimmed.replace(/^[+-]/, ""));
	const value = trimmed.startsWith("+") ? -magnitude : Number(trimmed);
	if (value < -10 || value > 54) return { valid: false, value: null };
	return { valid: true, value: value === 0 ? 0 : value };
}

/** An index as a golfer writes it: "18.4", or "+1.2" for a plus handicap. */
export function formatHandicapIndex(value: number): string {
	return value < 0 ? `+${Math.abs(value).toFixed(1)}` : value.toFixed(1);
}

export function courseHandicap(
	handicapIndex: number,
	slopeRating: number,
	courseRating: number,
	par: number,
): number {
	return handicapIndex * (slopeRating / 113) + (courseRating - par);
}

export function playingHandicap(
	handicapIndex: number,
	slopeRating: number,
	courseRating: number,
	par: number,
): number {
	return Math.round(
		courseHandicap(handicapIndex, slopeRating, courseRating, par),
	);
}

/**
 * How many holes a course rating covers. 9-hole ratings (about 27–37) sit far
 * below any 18-hole rating (about 55–80), so the rating itself tells.
 */
export function ratedHoles(courseRating: number): 9 | 18 {
	return courseRating < 45 ? 9 : 18;
}

/**
 * The course rating for a round of `holeCount` holes on a tee: half the
 * tee's 18-hole rating for 9 holes, double a 9-hole rating for 18 holes.
 */
function roundCourseRating(courseRating: number, holeCount: number): number {
	const nine = holeCount <= 9;
	const rated = ratedHoles(courseRating);
	if (nine && rated === 18) return courseRating / 2;
	if (!nine && rated === 9) return courseRating * 2;
	return courseRating;
}

/**
 * WHS playing handicap for a round of `holeCount` holes on a tee. A 9-hole
 * round uses half the index and a 9-hole course rating. `par` is the
 * round's par.
 */
export function roundPlayingHandicap(
	handicapIndex: number,
	tee: { slopeRating: number; courseRating: number },
	par: number,
	holeCount: number,
): number {
	return playingHandicap(
		holeCount <= 9 ? handicapIndex / 2 : handicapIndex,
		tee.slopeRating,
		roundCourseRating(tee.courseRating, holeCount),
		par,
	);
}

/**
 * The playing handicap a typed index would give on a tee, for display while
 * setting up a round; `rounds.start` computes the real one. Undefined until
 * there is a valid index, a tee and a par to compare against.
 */
export function playingHandicapPreview(
	indexText: string,
	tee: { slopeRating: number; courseRating: number } | undefined,
	par: number,
	holeCount: number,
): number | undefined {
	const index = parseHandicapIndex(indexText).value;
	if (index === null || !tee || par === 0) return undefined;
	return roundPlayingHandicap(index, tee, par, holeCount);
}

/**
 * WHS adjusted gross score: every hole capped at net double bogey
 * (par + 2 + strokes received). Callers must pass fully played rounds —
 * rounds containing NR holes don't produce a differential.
 */
export function adjustedGrossScore(
	holes: ReadonlyArray<{ par: number; strokeIndex: number }>,
	strokes: ReadonlyArray<number>,
	playingHcp: number,
): number {
	const received = strokesPerHole(holes, playingHcp);
	return holes.reduce((total, hole, i) => {
		const cap = hole.par + 2 + received[i];
		return total + Math.min(strokes[i], cap);
	}, 0);
}

export function scoreDifferential(
	adjustedGross: number,
	courseRating: number,
	slopeRating: number,
): number {
	const raw = (113 / slopeRating) * (adjustedGross - courseRating);
	return Math.round(raw * 10) / 10;
}

/**
 * Expected 9-hole score differential for a handicap index, used by WHS (and
 * the NGF) since 2024 to turn a 9-hole score into an 18-hole differential.
 * The official formula is unpublished; this linear fit reproduces the
 * published worked examples to within 0.1.
 */
export function expectedNineHoleDifferential(handicapIndex: number): number {
	return Math.round((0.52 * handicapIndex + 1.2) * 10) / 10;
}

/** WHS posts no score for fewer holes than this (APP-2061). */
export const MIN_COUNTING_HOLES = 9;

/** Why a finished round has no differential, where the player can act on it. */
export type NoDifferentialReason = "tooFewHoles";

/**
 * Whether a round of `holeCount` holes with `played` of them played can count
 * for a differential, as far as the number of holes goes.
 */
export function noDifferentialReason(
	holeCount: number,
	played: number,
): NoDifferentialReason | null {
	return (holeCount === 9 || holeCount === 18) && played < MIN_COUNTING_HOLES
		? "tooFewHoles"
		: null;
}

const tenths = (value: number) => Math.round(value * 10) / 10;

/**
 * The 18-hole score differential a finished round counts for, or null when
 * it can't count. `played` are the hole indexes that were played (all of
 * them by default); each needs strokes.
 *
 * - 18 holes: the plain differential.
 * - 9 holes: plus the expected 9-hole differential for the index.
 * - 10–17 of 18 holes (WHS 2024, APP-2061): the differential of the holes
 *   played, on the course rating prorated to them, plus the expected
 *   differential for the holes not played. Nine of 18 is the 9-hole rule.
 * - Fewer than 9 holes: null.
 *
 * Every case but 18 holes needs `handicapIndex`.
 */
export function roundDifferential(round: {
	holes: ReadonlyArray<{ par: number; strokeIndex: number }>;
	strokes: ReadonlyArray<number | null>;
	playingHandicap: number;
	handicapIndex?: number;
	tee: { slopeRating: number; courseRating: number };
	played?: ReadonlyArray<number>;
}): number | null {
	const count = round.holes.length;
	if (count !== 9 && count !== 18) return null;
	const played = round.played ?? round.holes.map((_, i) => i);
	if (played.length < MIN_COUNTING_HOLES) return null;
	if (played.some((i) => round.strokes[i] == null)) return null;
	if (played.length === count) {
		const gross = adjustedGrossScore(
			round.holes,
			round.strokes as number[],
			round.playingHandicap,
		);
		const differential = scoreDifferential(
			gross,
			roundCourseRating(round.tee.courseRating, count),
			round.tee.slopeRating,
		);
		if (count === 18) return differential;
		if (round.handicapIndex === undefined) return null;
		return tenths(
			differential + expectedNineHoleDifferential(round.handicapIndex),
		);
	}
	// A 9-hole round has to be played whole: 9 is the minimum.
	if (count === 9 || round.handicapIndex === undefined) return null;
	const received = strokesPerHole(round.holes, round.playingHandicap);
	const gross = played.reduce((total, i) => {
		const cap = round.holes[i].par + 2 + received[i];
		return total + Math.min(round.strokes[i] as number, cap);
	}, 0);
	const rating =
		(roundCourseRating(round.tee.courseRating, 18) * played.length) / 18;
	const playedDifferential = (113 / round.tee.slopeRating) * (gross - rating);
	const expected =
		(expectedNineHoleDifferential(round.handicapIndex) * (18 - played.length)) /
		9;
	return tenths(playedDifferential + expected);
}

/** WHS small-sample table: how many differentials count + adjustment. */
const SMALL_SAMPLE: Record<number, { count: number; adjustment: number }> = {
	3: { count: 1, adjustment: -2 },
	4: { count: 1, adjustment: -1 },
	5: { count: 1, adjustment: 0 },
	6: { count: 2, adjustment: -1 },
	7: { count: 2, adjustment: 0 },
	8: { count: 2, adjustment: 0 },
	9: { count: 3, adjustment: 0 },
	10: { count: 3, adjustment: 0 },
	11: { count: 3, adjustment: 0 },
	12: { count: 4, adjustment: 0 },
	13: { count: 4, adjustment: 0 },
	14: { count: 4, adjustment: 0 },
	15: { count: 5, adjustment: 0 },
	16: { count: 5, adjustment: 0 },
	17: { count: 6, adjustment: 0 },
	18: { count: 6, adjustment: 0 },
	19: { count: 7, adjustment: 0 },
};

function countingRule(sample: number): { count: number; adjustment: number } {
	if (sample < MIN_DIFFERENTIALS) return { count: 0, adjustment: 0 };
	return SMALL_SAMPLE[sample] ?? { count: 8, adjustment: 0 };
}

/**
 * Which of the chronological differentials (oldest first) count towards the
 * would-be index: the positions of the lowest ones in the latest 20, best
 * first. Of equal differentials the newest counts. Empty below 3.
 */
export function countingDifferentials(
	differentials: ReadonlyArray<number>,
): number[] {
	const start = Math.max(0, differentials.length - WHS_WINDOW);
	const recent = differentials
		.map((value, position) => ({ value, position }))
		.slice(start);
	return recent
		.sort((a, b) => a.value - b.value || b.position - a.position)
		.slice(0, countingRule(recent.length).count)
		.map(({ position }) => position);
}

/**
 * "Would-be" handicap index from chronological differentials (oldest first).
 * Not an official index — official handicaps stay with the NGF.
 */
export function wouldBeIndex(
	differentials: ReadonlyArray<number>,
): number | null {
	const counting = countingDifferentials(differentials);
	if (counting.length === 0) return null;
	const { adjustment } = countingRule(
		Math.min(differentials.length, WHS_WINDOW),
	);
	const total = counting.reduce((sum, i) => sum + differentials[i], 0);
	return Math.round((total / counting.length + adjustment) * 10) / 10;
}

/**
 * The would-be index from `rounds.history` rows (newest first): its current
 * value and how many differentials it looks at.
 */
export function wouldBeFromHistory(
	rounds: ReadonlyArray<{ differential: number | null }>,
): { index: number | null; counted: number } {
	const differentials = rounds
		.map((r) => r.differential)
		.filter((d): d is number => d !== null)
		.reverse();
	return {
		index: wouldBeIndex(differentials),
		counted: Math.min(differentials.length, WHS_WINDOW),
	};
}

export interface DifferentialPoint<Round> {
	round: Round;
	differential: number;
	/** One of the differentials the current index is made of. */
	counts: boolean;
	/** The would-be index until the next point; null before the third
	 *  differential. */
	index: number | null;
}

/**
 * The differentials among the latest 20 finished rounds, oldest first, each
 * with the running index. Pass `TREND_ROUNDS` rows of `rounds.history` (newest
 * first). Every index looks at 20 finished rounds, as `wouldBeFromHistory` does
 * over the latest 20, so the last one equals it: rounds without a differential
 * after a point are in its window too.
 */
export function differentialTrend<
	Round extends { differential: number | null },
>(rounds: ReadonlyArray<Round>): DifferentialPoint<Round>[] {
	const points: Omit<DifferentialPoint<Round>, "counts">[] = [];
	let windowStart = 0;
	for (const [i, round] of rounds.slice(0, WHS_WINDOW).entries()) {
		if (round.differential === null) continue;
		const window = rounds.slice(windowStart, windowStart + WHS_WINDOW);
		points.push({
			round,
			differential: round.differential,
			index: wouldBeFromHistory(window).index,
		});
		windowStart = i + 1;
	}
	points.reverse();
	const counting = new Set(
		countingDifferentials(points.map((p) => p.differential)),
	);
	return points.map((point, i) => ({ ...point, counts: counting.has(i) }));
}
