import { describe, expect, it } from "vitest";
import type { LiveRound } from "../../../../convex/liveShares";
import { currentHole, gameLine, liveSides } from "./live-round";

const unnamed = (n: number) => `Player ${n}`;

function round(overrides: Partial<LiveRound> = {}): LiveRound {
	return {
		courseName: "Oude Maas",
		loopLabel: undefined,
		teeName: "Geel",
		startedAt: Date.UTC(2026, 11, 25, 9),
		format: "stroke",
		formatOptions: undefined,
		teams: undefined,
		finished: false,
		currentHoleIndex: 2,
		startHoleIndex: 0,
		holes: [
			{ ref: "1", par: 4, strokeIndex: 1 },
			{ ref: "2", par: 3, strokeIndex: 2 },
			{ ref: "3", par: 5, strokeIndex: 3 },
		],
		players: [
			{ label: "AS", playingHandicap: 0 },
			{ label: "", playingHandicap: 3 },
			{ label: "CD", playingHandicap: 0 },
		],
		scores: [
			{ holeIndex: 0, playerIndex: 0, strokes: 5, nr: undefined },
			{ holeIndex: 1, playerIndex: 0, strokes: 3, nr: undefined },
			{ holeIndex: 0, playerIndex: 1, strokes: 4, nr: undefined },
			{ holeIndex: 1, playerIndex: 1, strokes: undefined, nr: true },
		],
		...overrides,
	};
}

describe("liveSides", () => {
	it("ranks by strokes against par, unplayed last, unnamed numbered", () => {
		const sides = liveSides(round(), unnamed);
		expect(sides.map((s) => [s.label, s.position, s.thru, s.vsPar])).toEqual([
			["Player 2", 1, 2, 0],
			["AS", 2, 2, 1],
			["CD", 3, 0, 0],
		]);
		expect(sides[0].cells[1]).toEqual({ strokes: null, nr: true });
		expect(sides[0].cells[2]).toBeNull();
	});

	it("ranks Stableford by points with playing handicaps", () => {
		const sides = liveSides(round({ format: "stableford" }), unnamed);
		// Player 2 gets a stroke on each hole: 3 points, then 0 for the pick-up.
		expect(sides.map((s) => [s.label, s.points])).toEqual([
			["AS", 3],
			["Player 2", 3],
			["CD", 0],
		]);
		expect(sides.map((s) => s.position)).toEqual([1, 1, 3]);
	});

	it("scores a scramble per team", () => {
		const sides = liveSides(
			round({
				format: "scramble",
				teams: [{ playerIndexes: [0, 1] }, { playerIndexes: [2] }],
			}),
			unnamed,
		);
		// Scramble scores are stored per team: team 1 holds the second row.
		expect(sides.map((s) => [s.label, s.vsPar])).toEqual([
			["CD", 0],
			["AS & Player 2", 1],
		]);
	});
});

describe("currentHole", () => {
	it("is the round's hole until it is finished", () => {
		expect(currentHole(round())).toMatchObject({ index: 2, ref: "3", par: 5 });
		expect(currentHole(round({ finished: true }))).toBeNull();
	});
});

describe("gameLine", () => {
	it("is null for stroke play and says who leads a match", () => {
		expect(gameLine(round(), unnamed)).toBeNull();
		const match = gameLine(
			round({
				format: "match",
				players: [
					{ label: "AS", playingHandicap: 0 },
					{ label: "BV", playingHandicap: 0 },
				],
				scores: [
					{ holeIndex: 0, playerIndex: 0, strokes: 4, nr: undefined },
					{ holeIndex: 0, playerIndex: 1, strokes: 5, nr: undefined },
				],
			}),
			unnamed,
		);
		expect(match).toEqual({ kind: "match", leader: "AS", up: 1, toPlay: 2 });
	});
});
