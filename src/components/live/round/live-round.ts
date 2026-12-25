import { countedStrokes, hasResult, scoreAt } from "@fairway/core/round";
import { formatStanding } from "@fairway/core/round-formats";
import { stablefordPoints, strokesPerHole } from "@fairway/core/scoring";
import type { LiveRound } from "../../../../convex/liveShares";

/** One side's result on one hole: strokes, a pick-up, or nothing yet. */
export type LiveCell = { strokes: number | null; nr: boolean } | null;

export interface LiveSide {
	index: number;
	/** Initials or names; empty when the player has no name. */
	label: string;
	cells: LiveCell[];
	/** Holes with a result. */
	thru: number;
	strokes: number;
	/** Strokes against par over the holes with strokes. */
	vsPar: number;
	/** Stableford points with the side's playing handicap. */
	points: number;
	position: number;
}

/** A scramble scores per team; every other format per player. */
function sideLabels(round: LiveRound, unnamed: (n: number) => string) {
	const label = (i: number) => round.players[i]?.label || unnamed(i + 1);
	if (round.format !== "scramble" || !round.teams?.length) {
		return round.players.map((_, i) => label(i));
	}
	return round.teams.map((team) => team.playerIndexes.map(label).join(" & "));
}

function handicapOf(round: LiveRound, side: number): number {
	if (round.format !== "scramble" || !round.teams?.length) {
		return round.players[side]?.playingHandicap ?? 0;
	}
	// The live page ranks a scramble on gross; points use no allowance.
	return 0;
}

/**
 * The live page's standings: every side with its card, ranked by points for
 * Stableford and by strokes against par for everything else. A side that has
 * played no hole goes last.
 */
export function liveSides(
	round: LiveRound,
	unnamed: (n: number) => string,
): LiveSide[] {
	const labels = sideLabels(round, unnamed);
	const sides = labels.map((label, index): LiveSide => {
		const received = strokesPerHole(round.holes, handicapOf(round, index));
		const cells: LiveCell[] = round.holes.map((_, h) => {
			const score = scoreAt(round.scores, h, index);
			if (!hasResult(score)) return null;
			return { strokes: countedStrokes(score), nr: score?.nr === true };
		});
		let thru = 0;
		let strokes = 0;
		let vsPar = 0;
		let points = 0;
		cells.forEach((cell, h) => {
			if (!cell) return;
			thru += 1;
			points += stablefordPoints(round.holes[h], cell.strokes, received[h]);
			if (cell.strokes === null) return;
			strokes += cell.strokes;
			vsPar += cell.strokes - round.holes[h].par;
		});
		return { index, label, cells, thru, strokes, vsPar, points, position: 0 };
	});
	const stableford = round.format === "stableford";
	const key = (s: LiveSide) => (stableford ? -s.points : s.vsPar);
	const ranked = [...sides].sort(
		(a, b) =>
			Number(a.thru === 0) - Number(b.thru === 0) ||
			key(a) - key(b) ||
			a.index - b.index,
	);
	ranked.forEach((side, i) => {
		const previous = ranked[i - 1];
		side.position =
			previous && previous.thru > 0 && key(previous) === key(side)
				? previous.position
				: i + 1;
	});
	return ranked;
}

/** The hole the group is on: the round's current hole, until it is over. */
export function currentHole(round: LiveRound) {
	if (round.finished) return null;
	const index = Math.min(
		Math.max(0, round.currentHoleIndex),
		round.holes.length - 1,
	);
	return { index, ...round.holes[index] };
}

export type GameLine =
	| { kind: "match"; leader: string | null; up: number; toPlay: number }
	| { kind: "skins"; won: { label: string; skins: number }[]; carried: number }
	| { kind: "sixes"; totals: { label: string; points: number }[] };

/** Where a match, skins or sixes game stands, in one line; null otherwise. */
export function gameLine(
	round: LiveRound,
	unnamed: (n: number) => string,
): GameLine | null {
	const labels = sideLabels(round, unnamed);
	const standing = formatStanding({
		format: round.format,
		formatOptions: round.formatOptions,
		teams: round.teams,
		players: round.players,
		startHoleIndex: round.startHoleIndex,
		holes: round.holes,
		scores: round.scores,
	});
	if (!standing) return null;
	switch (standing.kind) {
		case "match":
			return {
				kind: "match",
				leader: standing.leader === null ? null : labels[standing.leader],
				up: standing.up,
				toPlay: standing.toPlay,
			};
		case "skins":
			return {
				kind: "skins",
				won: standing.won.map((skins, i) => ({ label: labels[i], skins })),
				carried: standing.carried,
			};
		case "sixes":
			return {
				kind: "sixes",
				totals: standing.totals.map((points, i) => ({
					label: labels[i],
					points,
				})),
			};
		default:
			return null;
	}
}
