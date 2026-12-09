/**
 * Your biggest leak (APP-1288): the one category that costs the owner the most
 * strokes in their last 20 rounds compared with their 5 best, from the per-hole
 * fields the score sheet records today. It is not strokes gained (APP-236).
 */
import { hasFairway, type MissSide } from "./round";

/** The rounds the rule looks at: the owner's latest finished ones. */
export const LEAK_WINDOW = 20;
/** How many of the window's best rounds form the baseline. */
export const LEAK_BASELINE = 5;
/** With fewer finished rounds there is no leak at all, not even "none". */
export const LEAK_MIN_ROUNDS = 5;
/** A gap below this many strokes per 18 holes is no clear leak. */
export const LEAK_THRESHOLD = 0.5;
/** The approach category counts approaches from this close to the green. */
export const APPROACH_METERS = 100;

/** Rates are per hole scaled to this, so 9- and 18-hole rounds compare. */
const PER_ROUND = 18;

/**
 * Every category, in the fixed order that breaks a tie between equal gaps:
 * the earlier one wins.
 */
export const LEAK_CATEGORIES = [
	"threePutts",
	"penalties",
	"doubleBogeyPar3",
	"doubleBogeyPar4",
	"doubleBogeyPar5",
	"greenInside100",
	"fairwayLeft",
	"fairwayRight",
] as const;

export type LeakCategory = (typeof LEAK_CATEGORIES)[number];

/** The owner's result on one hole, as stored, plus the marked shots. */
export interface LeakHole {
	ref: string;
	par: number;
	strokes?: number;
	putts?: number;
	penalties?: number;
	nr?: boolean;
	fir?: boolean;
	firMiss?: MissSide;
	gir?: boolean;
	/**
	 * Each marked shot's distance to the green centre in meters, in marking
	 * order. Absent when the hole has no marked shots or no green on the map.
	 */
	shotMeters?: number[];
}

export interface LeakRound {
	id: string;
	startedAt: number;
	courseId: string;
	courseName: string;
	/** The owner's WHS score differential; null where the round has none. */
	differential: number | null;
	holes: LeakHole[];
}

/** What one hole adds to a category: how often it happened and the strokes it cost. */
interface HoleCost {
	events: number;
	cost: number;
}

const NONE: HoleCost = { events: 0, cost: 0 };
const ONE: HoleCost = { events: 1, cost: 1 };

const played = (hole: LeakHole) =>
	hole.nr === true || hole.strokes !== undefined;

const doubleBogeyPar: Partial<Record<LeakCategory, number>> = {
	doubleBogeyPar3: 3,
	doubleBogeyPar4: 4,
	doubleBogeyPar5: 5,
};

/**
 * Where the approach was played from: the last marked shot among the strokes
 * that could still reach the green in regulation (par − 2 of them).
 */
function approachMeters(hole: LeakHole): number | undefined {
	const regulation = (hole.shotMeters ?? []).slice(
		0,
		Math.max(1, hole.par - 2),
	);
	return regulation[regulation.length - 1];
}

/**
 * What a hole adds to a category, or null when the hole did not record what
 * the category needs. The cost is in strokes:
 * - 3-putts: putts beyond 2. A picked-up hole has no putting result.
 * - penalties: the penalty strokes.
 * - double bogey or worse: strokes beyond bogey; a pick-up counts as one.
 * - missed green from within 100 m, fairway missed left or right: 1 stroke
 *   per miss, an estimate.
 */
export function holeCost(
	category: LeakCategory,
	hole: LeakHole,
): HoleCost | null {
	switch (category) {
		case "threePutts":
			if (hole.nr || hole.putts === undefined) return null;
			return hole.putts >= 3 ? { events: 1, cost: hole.putts - 2 } : NONE;
		case "penalties":
			if (!played(hole) || hole.penalties === undefined) return null;
			return { events: hole.penalties, cost: hole.penalties };
		case "doubleBogeyPar3":
		case "doubleBogeyPar4":
		case "doubleBogeyPar5": {
			if (!played(hole)) return null;
			if (hole.par !== doubleBogeyPar[category]) return NONE;
			if (hole.nr || hole.strokes === undefined) return ONE;
			const beyondBogey = hole.strokes - (hole.par + 1);
			return beyondBogey > 0 ? { events: 1, cost: beyondBogey } : NONE;
		}
		case "greenInside100": {
			const meters = approachMeters(hole);
			if (!played(hole) || hole.gir === undefined || meters === undefined) {
				return null;
			}
			return meters <= APPROACH_METERS && !hole.gir ? ONE : NONE;
		}
		case "fairwayLeft":
		case "fairwayRight": {
			if (!played(hole)) return null;
			// A par 3 has no fairway: no miss, but it is a hole of the round.
			if (!hasFairway(hole.par)) return NONE;
			if (hole.fir === undefined) return null;
			const side = category === "fairwayLeft" ? "left" : "right";
			return !hole.fir && hole.firMiss === side ? ONE : NONE;
		}
	}
}

/** The hole recorded the field itself, not only a result the category ignores. */
function recordsField(category: LeakCategory, hole: LeakHole): boolean {
	if (category === "fairwayLeft" || category === "fairwayRight") {
		return hasFairway(hole.par) && hole.fir !== undefined && played(hole);
	}
	return holeCost(category, hole) !== null;
}

/** A category's sum over holes: events, their cost and the holes counted. */
export interface Tally {
	holes: number;
	events: number;
	cost: number;
}

/**
 * One round's tally for a category, or null when the round never recorded
 * the field (no putts recorded means no 3-putt rate).
 */
export function roundTally(
	category: LeakCategory,
	round: LeakRound,
): Tally | null {
	if (!round.holes.some((hole) => recordsField(category, hole))) return null;
	const tally = { holes: 0, events: 0, cost: 0 };
	for (const hole of round.holes) {
		const c = holeCost(category, hole);
		if (!c) continue;
		tally.holes += 1;
		tally.events += c.events;
		tally.cost += c.cost;
	}
	return tally;
}

/** Events per 18 holes. */
export const perRound = (count: number, holes: number): number =>
	holes > 0 ? (count / holes) * PER_ROUND : 0;

/** The tallies of the rounds that recorded the category, pooled. */
function pooled(category: LeakCategory, rounds: readonly LeakRound[]) {
	const total = { rounds: 0, holes: 0, events: 0, cost: 0 };
	for (const round of rounds) {
		const tally = roundTally(category, round);
		if (!tally) continue;
		total.rounds += 1;
		total.holes += tally.holes;
		total.events += tally.events;
		total.cost += tally.cost;
	}
	return total;
}

/** Strokes over par per scored hole: how a round without a differential ranks. */
function overParPerHole(round: LeakRound): number {
	const scored = round.holes.filter((h) => !h.nr && h.strokes !== undefined);
	if (scored.length === 0) return Infinity;
	const over = scored.reduce((t, h) => t + (h.strokes ?? 0) - h.par, 0);
	return over / scored.length;
}

/**
 * The window's best rounds: the lowest differentials. Rounds without one (no
 * handicap at the time) rank after them, by strokes over par per hole.
 */
export function bestRounds(rounds: readonly LeakRound[]): LeakRound[] {
	const rank = (round: LeakRound) => round.differential ?? Infinity;
	return [...rounds]
		.sort(
			(a, b) =>
				rank(a) - rank(b) ||
				overParPerHole(a) - overParPerHole(b) ||
				b.startedAt - a.startedAt,
		)
		.slice(0, LEAK_BASELINE);
}

export interface CategoryGap {
	category: LeakCategory;
	/** Events per 18 holes over the window. */
	rate: number;
	/** Events per 18 holes over the best rounds. */
	baseline: number;
	/** Strokes per 18 holes over the best rounds. */
	baselineCost: number;
	/** Strokes per 18 holes the window loses against the best rounds. */
	gap: number;
	/** Rounds in the window that recorded the category. */
	rounds: number;
}

export interface LeakAnalysis {
	/** The window, newest first. */
	rounds: LeakRound[];
	/** Ids of the best rounds in the window. */
	best: string[];
	/**
	 * Every category recorded in both the window and the best rounds, largest
	 * gap first; equal gaps keep the fixed order.
	 */
	categories: CategoryGap[];
	/** The biggest leak; null when no gap reaches the threshold. */
	leak: CategoryGap | null;
}

/** Largest gap first; equal gaps keep `LEAK_CATEGORIES` order. */
const byGap = <T extends { category: LeakCategory; gap: number }>(a: T, b: T) =>
	b.gap - a.gap ||
	LEAK_CATEGORIES.indexOf(a.category) - LEAK_CATEGORIES.indexOf(b.category);

/**
 * The biggest leak over the owner's finished rounds (any order). Null with
 * fewer than `LEAK_MIN_ROUNDS`.
 */
export function analyseLeak(
	finished: readonly LeakRound[],
): LeakAnalysis | null {
	const rounds = [...finished]
		.sort((a, b) => b.startedAt - a.startedAt)
		.slice(0, LEAK_WINDOW);
	if (rounds.length < LEAK_MIN_ROUNDS) return null;
	const best = bestRounds(rounds);

	const categories: CategoryGap[] = [];
	for (const category of LEAK_CATEGORIES) {
		const all = pooled(category, rounds);
		const base = pooled(category, best);
		if (all.rounds === 0 || base.rounds === 0) continue;
		const baselineCost = perRound(base.cost, base.holes);
		categories.push({
			category,
			rate: perRound(all.events, all.holes),
			baseline: perRound(base.events, base.holes),
			baselineCost,
			gap: perRound(all.cost, all.holes) - baselineCost,
			rounds: all.rounds,
		});
	}
	categories.sort(byGap);
	const top = categories[0];
	return {
		rounds,
		best: best.map((r) => r.id),
		categories,
		leak: top && top.gap >= LEAK_THRESHOLD ? top : null,
	};
}

export interface RoundLeak {
	category: LeakCategory;
	/** How often it happened in this round (penalties: the strokes). */
	events: number;
	/** Events per 18 holes over the best rounds. */
	baseline: number;
	/** Strokes per 18 holes this round lost against the best rounds. */
	gap: number;
}

/**
 * The same rule for one round against the window's best rounds: its leak, or
 * null when no category cost it half a stroke per 18 more.
 */
export function roundLeak(
	round: LeakRound,
	analysis: LeakAnalysis,
): RoundLeak | null {
	const gaps: RoundLeak[] = [];
	for (const c of analysis.categories) {
		const tally = roundTally(c.category, round);
		if (!tally) continue;
		gaps.push({
			category: c.category,
			events: tally.events,
			baseline: c.baseline,
			gap: perRound(tally.cost, tally.holes) - c.baselineCost,
		});
	}
	gaps.sort(byGap);
	const top = gaps[0];
	return top && top.gap >= LEAK_THRESHOLD ? top : null;
}

export interface TrendPoint {
	roundId: string;
	/** Events per 18 holes; null when the round did not record the category. */
	rate: number | null;
	best: boolean;
}

/** A category's rate per round over the window, oldest first. */
export function leakTrend(
	category: LeakCategory,
	analysis: LeakAnalysis,
): TrendPoint[] {
	const best = new Set(analysis.best);
	return [...analysis.rounds].reverse().map((round) => {
		const tally = roundTally(category, round);
		return {
			roundId: round.id,
			rate: tally ? perRound(tally.events, tally.holes) : null,
			best: best.has(round.id),
		};
	});
}

export interface CostlyHole {
	courseId: string;
	courseName: string;
	ref: string;
	par: number;
	/** Rounds in the window that played the hole. */
	played: number;
	events: number;
	cost: number;
}

/**
 * The holes where a category cost the most strokes over the window, at most
 * `limit`; holes where it never happened are left out.
 */
export function costliestHoles(
	category: LeakCategory,
	analysis: LeakAnalysis,
	limit = 3,
): CostlyHole[] {
	const byHole = new Map<string, CostlyHole>();
	for (const round of analysis.rounds) {
		for (const hole of round.holes) {
			if (!played(hole)) continue;
			const key = `${round.courseId}:${hole.ref}`;
			const entry = byHole.get(key) ?? {
				courseId: round.courseId,
				courseName: round.courseName,
				ref: hole.ref,
				par: hole.par,
				played: 0,
				events: 0,
				cost: 0,
			};
			entry.played += 1;
			const c = holeCost(category, hole);
			if (c) {
				entry.events += c.events;
				entry.cost += c.cost;
			}
			byHole.set(key, entry);
		}
	}
	return [...byHole.values()]
		.filter((h) => h.cost > 0)
		.sort((a, b) => b.cost - a.cost || b.events - a.events)
		.slice(0, limit);
}
