import { type HoleResult, livePath } from "@fairway/core/competition";
import { FAIRWAY_WEB_URL } from "@fairway/core/web-app";

/** The public leaderboard; the QR code and the shared link open it. */
export function boardLink(code: string): string {
	return `${FAIRWAY_WEB_URL}${livePath(code)}`;
}

interface FlightPlayers {
	players: ReadonlyArray<{ results: ReadonlyArray<HoleResult> }>;
}

/** Holes every player of the flight has a result for. */
export function flightThru(flight: FlightPlayers): number {
	const holes = Math.max(0, ...flight.players.map((p) => p.results.length));
	let thru = 0;
	for (let i = 0; i < holes; i++) {
		if (flight.players.every((p) => (p.results[i] ?? null) !== null)) thru++;
	}
	return thru;
}

/** A hole's saved results; null for a player without one yet. */
export function correctionDraft(
	flight: FlightPlayers,
	holeIndex: number,
): HoleResult[] {
	return flight.players.map((p) => p.results[holeIndex] ?? null);
}

/** The players' names, joined for a flight row. */
export function playerNames(flight: {
	players: ReadonlyArray<{ name: string }>;
}): string {
	return flight.players.map((p) => p.name).join(", ");
}
