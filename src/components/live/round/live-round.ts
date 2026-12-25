import { countedStrokes, hasResult, scoreAt } from "@fairway/core/round";
import { formatStanding, isNet } from "@fairway/core/round-formats";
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
	/** Strokes against par over the holes with strokes; net in a net scramble. */
	vsPar: number;
	/** Stableford points with the side's playing handicap. */
	points: number;
	/** No hole picked up, so the stroke total is a full card. */
	complete: boolean;
	/** 0 for a side that is not ranked: nothing played, or a gross card picked up. */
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
	return round.players[side]?.playingHandicap ?? 0;
}

function isScramble(round: LiveRound): boolean {
	return round.format === "scramble" && (round.teams?.length ?? 0) > 0;
}

/**
 * The live page's standings: every side with its card, ranked by points for
 * Stableford and by strokes against par for everything else. A scramble ranks
 * on Fairway's own team totals (net unless played gross) over the holes every
 * team has scored. A side that has played nothing, or picked up a hole in a
 * stroke game, is not ranked and goes last.
 */
export function liveSides(
	round: LiveRound,
	unnamed: (n: number) => string,
): LiveSide[] {
	const labels = sideLabels(round, unnamed);
	const scramble = isScramble(round) ? scrambleTotals(round) : null;
	const sides = labels.map((label, index): LiveSide => {
		const cells: LiveCell[] = round.holes.map((_, h) => {
			const score = scoreAt(round.scores, h, index);
			if (!hasResult(score)) return null;
			return { strokes: countedStrokes(score), nr: score?.nr === true };
		});
		const team = scramble?.teams[index];
		if (scramble && team) {
			return {
				index,
				label,
				cells,
				thru: scramble.played,
				strokes: team.strokes,
				vsPar: isNet(round.formatOptions) ? team.netVsPar : team.vsPar,
				points: 0,
				complete: team.pickedUp === 0,
				position: 0,
			};
		}
		const received = strokesPerHole(round.holes, handicapOf(round, index));
		let thru = 0;
		let strokes = 0;
		let vsPar = 0;
		let points = 0;
		let complete = true;
		cells.forEach((cell, h) => {
			if (!cell) return;
			thru += 1;
			points += stablefordPoints(round.holes[h], cell.strokes, received[h]);
			if (cell.strokes === null) {
				complete = false;
				return;
			}
			strokes += cell.strokes;
			vsPar += cell.strokes - round.holes[h].par;
		});
		return {
			index,
			label,
			cells,
			thru,
			strokes,
			vsPar,
			points,
			complete,
			position: 0,
		};
	});
	const stableford = round.format === "stableford";
	// Stableford counts a pick-up as 0 points; a stroke total without it is short.
	const ranked = (s: LiveSide) => s.thru > 0 && (stableford || s.complete);
	const key = (s: LiveSide) => (stableford ? -s.points : s.vsPar);
	const order = [...sides].sort(
		(a, b) =>
			Number(!ranked(a)) - Number(!ranked(b)) ||
			Number(a.thru === 0) - Number(b.thru === 0) ||
			(ranked(a) && ranked(b) ? key(a) - key(b) : 0) ||
			a.index - b.index,
	);
	order.forEach((side, i) => {
		if (!ranked(side)) return;
		const previous = order[i - 1];
		side.position =
			previous && ranked(previous) && key(previous) === key(side)
				? previous.position
				: i + 1;
	});
	return order;
}

function scrambleTotals(round: LiveRound) {
	const standing = formatStanding({
		format: round.format,
		formatOptions: round.formatOptions,
		teams: round.teams,
		players: round.players,
		startHoleIndex: round.startHoleIndex,
		holes: round.holes,
		scores: round.scores,
	});
	return standing?.kind === "scramble" ? standing : null;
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
	| {
			kind: "match";
			leader: string | null;
			up: number;
			toPlay: number;
			/** Set once the match is decided: "3&2", or "2 up" when `left` is 0. */
			result: { winner: string; up: number; left: number } | null;
			halved: boolean;
	  }
	| { kind: "skins"; won: { label: string; skins: number }[]; carried: number }
	| { kind: "sixes"; totals: { label: string; points: number }[] };

/** Where a match, skins or sixes game stands, in one line; null otherwise. */
export function gameLine(
	round: LiveRound,
	unnamed: (n: number) => string,
): GameLine | null {
	const labels = sideLabels(round, unnamed);
	const standing = formatStanding(
		{
			format: round.format,
			formatOptions: round.formatOptions,
			teams: round.teams,
			players: round.players,
			startHoleIndex: round.startHoleIndex,
			holes: round.holes,
			scores: round.scores,
		},
		round.playingOrder,
	);
	if (!standing) return null;
	switch (standing.kind) {
		case "match":
			return {
				kind: "match",
				leader: standing.leader === null ? null : labels[standing.leader],
				up: standing.up,
				toPlay: standing.toPlay,
				result: standing.result
					? {
							winner: labels[standing.result.winner],
							up: standing.result.up,
							left: standing.result.left,
						}
					: null,
				halved: standing.halved,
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
