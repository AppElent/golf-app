import {
	type CompetitionHole,
	formatPosition,
	type HoleResult,
	playerStanding,
	rankStandings,
} from "@fairway/core/competition";
import { fillStep, strokesPerHole } from "@fairway/core/scoring";
import type { LiveCompetition } from "../../../convex/competitions";

/** One leaderboard row: a player, their standing and position. */
export interface BoardRow {
	id: string;
	name: string;
	flight: number;
	handicapIndex?: number;
	position: string;
	thru: number;
	relative: number;
	total: number;
	results: HoleResult[];
	/** Strokes received per hole (net only; zeros for gross). */
	received: number[];
}

export function boardRows(competition: LiveCompetition): BoardRow[] {
	const { format, scoring, holes } = competition;
	const players = competition.flights.flatMap((flight) =>
		flight.players.map((player, i) => ({ flight, player, i })),
	);
	const ranked = rankStandings(
		format,
		holes.length,
		players.map((p) => ({
			entry: p,
			standing: playerStanding(format, scoring, holes, p.player),
		})),
	);
	return ranked.map(({ entry: { flight, player, i }, standing, ...rank }) => ({
		id: `${flight.number}-${i}`,
		name: player.name,
		flight: flight.number,
		handicapIndex: player.handicapIndex,
		position: formatPosition(rank),
		thru: standing.thru,
		relative: standing.relative,
		total: standing.total,
		results: player.results,
		received: strokesPerHole(
			holes,
			scoring === "net" ? (player.playingHandicap ?? 0) : 0,
		),
	}));
}

/** The class pair of a hole result's cell, by strokes against (net) par. */
export function cellClass(
	hole: CompetitionHole,
	result: HoleResult,
	received: number,
): string {
	if (result === null) return "text-stone";
	if (result === "nr") return "bg-triple-fill text-on-triple-fill";
	const step = fillStep(result - hole.par - received);
	switch (step) {
		case "eagle":
			return "rounded-full bg-eagle-fill text-on-eagle-fill";
		case "birdie":
			return "rounded-full bg-birdie-fill text-on-birdie-fill";
		case "par":
			return "text-ink";
		case "bogey":
			return "rounded-sm bg-bogey-fill text-on-bogey-fill";
		case "double":
			return "rounded-sm bg-double-fill text-on-double-fill";
		default:
			return "rounded-sm bg-triple-fill text-on-triple-fill";
	}
}

/** "+3", "0", "−2" with a real minus sign. */
export function signed(n: number): string {
	if (n === 0) return "0";
	return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}
