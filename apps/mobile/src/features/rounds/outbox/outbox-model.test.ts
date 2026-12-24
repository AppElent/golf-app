/** How the outbox's entries change the round the screens draw (APP-1244). */
import type { ActiveRound } from "../use-active-round";
import {
	type OutboxEntry,
	waitingHoles,
	withOutbox,
	withQueuedShots,
} from "./outbox-model";

const roundId = "r1" as ActiveRound["round"]["_id"];

const active = {
	round: { _id: roundId, currentHoleIndex: 0 },
	holes: [{ par: 4 }, { par: 3 }, { par: 5 }],
	scores: [
		{
			_id: "s1",
			roundId,
			holeIndex: 0,
			playerIndex: 0,
			strokes: 5,
			putts: 2,
			revision: 2,
		},
	],
} as unknown as ActiveRound;

let n = 0;
const entry = (fields: Omit<OutboxEntry, "id" | "at" | "roundId">) =>
	({ id: `e${++n}`, at: n, roundId, ...fields }) as OutboxEntry;

describe("withOutbox", () => {
	it("draws the stored round when nothing waits for it", () => {
		const other = { ...entry({ kind: "finish", args: {} }), roundId: "r2" };
		expect(withOutbox(active, [other as OutboxEntry])).toBe(active);
	});

	it("lays a queued score over the stored row, a revision further", () => {
		const shown = withOutbox(active, [
			entry({
				kind: "saveHole",
				args: {
					holeIndex: 0,
					scores: [{ playerIndex: 0, strokes: 4, revision: 2 }],
					advanceTo: 1,
				},
			}),
		]);
		expect(shown.scores[0]).toMatchObject({
			strokes: 4,
			putts: 2,
			revision: 3,
		});
		// Four strokes with two putts on a par 4: green in regulation.
		expect(shown.scores[0]?.gir).toBe(true);
		expect(shown.round.currentHoleIndex).toBe(1);
	});

	it("adds a row for a hole the server has no score on", () => {
		const shown = withOutbox(active, [
			entry({
				kind: "saveHole",
				args: { holeIndex: 1, scores: [{ playerIndex: 0, strokes: 3 }] },
			}),
		]);
		expect(shown.scores).toHaveLength(2);
		expect(shown.scores[1]).toMatchObject({
			holeIndex: 1,
			playerIndex: 0,
			strokes: 3,
			revision: 1,
		});
	});

	it("never lets a starting par replace a result", () => {
		const shown = withOutbox(active, [
			entry({
				kind: "saveHole",
				args: {
					holeIndex: 0,
					scores: [{ playerIndex: 0, strokes: 4, startingPar: true }],
				},
			}),
		]);
		expect(shown.scores[0]?.strokes).toBe(5);
	});

	it("clears a field the sheet cleared", () => {
		const shown = withOutbox(active, [
			entry({
				kind: "saveHole",
				args: { holeIndex: 0, scores: [{ playerIndex: 0, putts: null }] },
			}),
		]);
		expect(shown.scores[0]).not.toHaveProperty("putts");
	});

	it("follows queued hole moves and marks a queued finish", () => {
		const shown = withOutbox(active, [
			entry({ kind: "setCurrentHole", args: { holeIndex: 2 } }),
			entry({ kind: "finish", args: {} }),
		]);
		expect(shown.round.currentHoleIndex).toBe(2);
		expect(shown.finishWaiting).toBe(true);
	});
});

describe("waitingHoles", () => {
	it("counts each hole once, across saves and rounds", () => {
		const save = (holeIndex: number) =>
			entry({ kind: "saveHole", args: { holeIndex, scores: [] } });
		expect(
			waitingHoles([
				save(0),
				save(0),
				save(1),
				{ ...save(1), roundId: "r2" } as OutboxEntry,
				entry({ kind: "setCurrentHole", args: { holeIndex: 3 } }),
			]),
		).toBe(3);
	});
});

describe("withQueuedShots", () => {
	it("appends queued marks after the stored shots", () => {
		const mark = entry({
			kind: "mark",
			args: { holeIndex: 0, position: { lat: 52, lng: 5 }, markedAt: 7 },
		});
		const shots = withQueuedShots([], [mark], roundId);
		expect(shots).toEqual([
			expect.objectContaining({
				_id: `queued:${mark.id}`,
				holeIndex: 0,
				markedAt: 7,
			}),
		]);
	});

	it("keeps the stored list as it is when nothing is queued", () => {
		expect(withQueuedShots(undefined, [], roundId)).toBeUndefined();
	});
});
