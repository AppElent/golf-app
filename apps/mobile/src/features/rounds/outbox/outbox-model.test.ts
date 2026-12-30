/** How the outbox's entries change the round the screens draw (APP-1244). */
import type { ActiveRound } from "../use-active-round";
import {
	type OutboxEntry,
	operationId,
	readRow,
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

	it("dates a queued save by when it was queued, for the usual tee club (APP-1320)", () => {
		const first = entry({
			kind: "saveHole",
			args: { holeIndex: 1, scores: [{ playerIndex: 0, strokes: 4 }] },
		});
		const second = entry({
			kind: "saveHole",
			args: { holeIndex: 2, scores: [{ playerIndex: 0, strokes: 5 }] },
		});
		const shown = withOutbox(active, [first, second]);
		expect(shown.scores.map((s) => s.updatedAt).slice(-2)).toEqual([
			first.at,
			second.at,
		]);
	});

	it("keeps a result without a club when a starting club arrives late (APP-1320)", () => {
		const shown = withOutbox(active, [
			entry({
				kind: "saveHole",
				args: {
					holeIndex: 0,
					scores: [
						{
							playerIndex: 0,
							strokes: 4,
							teeClub: "Driver",
							startingPar: true,
						},
					],
				},
			}),
		]);
		expect(shown.scores[0]).not.toHaveProperty("teeClub");
	});

	it("changes a club with its id and mark, and keeps them under a late starting par (APP-2344)", () => {
		const withClub = {
			...active,
			scores: [
				{
					...active.scores[0],
					teeClub: "3w",
					teeClubId: "c1",
					teeClubDefault: true,
				},
			],
		} as unknown as ActiveRound;
		const save = (score: Record<string, unknown>) =>
			withOutbox(withClub, [
				entry({
					kind: "saveHole",
					args: { holeIndex: 0, scores: [{ playerIndex: 0, ...score }] },
				}),
			]).scores[0];
		const changed = save({
			teeClub: "5w",
			teeClubDefault: null,
			teeClubId: null,
		});
		expect(changed).toMatchObject({ teeClub: "5w" });
		expect(changed).not.toHaveProperty("teeClubId");
		expect(changed).not.toHaveProperty("teeClubDefault");
		const cleared = save({
			teeClub: null,
			teeClubDefault: null,
			teeClubId: null,
		});
		for (const key of ["teeClub", "teeClubId", "teeClubDefault"]) {
			expect(cleared).not.toHaveProperty(key);
		}
		expect(
			save({
				startingPar: true,
				strokes: 4,
				teeClub: "Driver",
				teeClubDefault: true,
				teeClubId: null,
			}),
		).toMatchObject({ teeClub: "3w", teeClubId: "c1", teeClubDefault: true });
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

describe("a save the server stored, its answer lost (APP-2146)", () => {
	const save = (strokes: number, revision?: number) =>
		entry({
			kind: "saveHole",
			args: {
				holeIndex: 0,
				scores: [
					{
						playerIndex: 0,
						strokes,
						...(revision === undefined ? {} : { revision }),
					},
				],
			},
		});
	const stored = (by: OutboxEntry, strokes: number, revision: number) =>
		({
			...active,
			scores: [
				{
					...active.scores[0],
					strokes,
					revision,
					operationId: operationId(by),
				},
			],
		}) as ActiveRound;

	it("is not counted again once the round shows it", () => {
		const first = save(4, 2);
		const shown = withOutbox(stored(first, 4, 3), [first]);
		expect(shown.scores[0]).toMatchObject({ strokes: 4, revision: 3 });
		// An edit now reads the server's own revision: no false conflict.
		expect(readRow(shown.scores[0])).toEqual({
			revision: 3,
			readOperationId: operationId(first),
		});
	});

	it("still lays the saves after it over the row", () => {
		const first = save(4, 2);
		const second = save(3, 3);
		const shown = withOutbox(stored(first, 4, 3), [first, second]);
		expect(shown.scores[0]).toMatchObject({
			strokes: 3,
			revision: 4,
			operationId: operationId(second),
		});
	});

	it("skips the earlier saves of the row too, when a later one is stored", () => {
		const first = save(4, 2);
		const second = save(3, 3);
		const shown = withOutbox(stored(second, 3, 4), [first, second]);
		expect(shown.scores[0]).toMatchObject({ strokes: 3, revision: 4 });
	});

	it("skips a resent Watch save alone, never the phone's newer saves before it", () => {
		// The Watch's save stored, its answer lost; the phone then queued a
		// newer score offline, and the Watch resent its save after it.
		const phone = entry({
			kind: "saveHole",
			args: { holeIndex: 1, scores: [{ playerIndex: 0, strokes: 2 }] },
		});
		const watch = { ...save(4, 2), id: "watch-w1" } as OutboxEntry;
		const shown = withOutbox(stored(watch, 4, 3), [phone, watch]);
		expect(shown.scores.find((r) => r.holeIndex === 0)).toMatchObject({
			strokes: 4,
			revision: 3,
		});
		expect(shown.scores.find((r) => r.holeIndex === 1)).toMatchObject({
			strokes: 2,
			revision: 1,
		});
	});

	it("does not move Play back to its hole, but keeps the moves after it", () => {
		const first = {
			...save(4, 2),
			args: { ...save(4, 2).args, advanceTo: 1 },
		} as OutboxEntry;
		// Another device moved the round on since.
		const moved = (round: ActiveRound) =>
			({
				...round,
				round: { ...round.round, currentHoleIndex: 5 },
			}) as ActiveRound;
		expect(
			withOutbox(moved(stored(first, 4, 3)), [first]).round.currentHoleIndex,
		).toBe(5);
		const next = entry({ kind: "setCurrentHole", args: { holeIndex: 6 } });
		expect(
			withOutbox(moved(stored(first, 4, 3)), [first, next]).round
				.currentHoleIndex,
		).toBe(6);
	});
});

describe("readRow", () => {
	it("names the queued save a row was read over", () => {
		const queued = entry({
			kind: "saveHole",
			args: { holeIndex: 0, scores: [{ playerIndex: 0, strokes: 4 }] },
		});
		const shown = withOutbox(active, [queued]);
		expect(readRow(shown.scores[0])).toEqual({
			revision: 3,
			readOperationId: operationId(queued),
		});
	});

	it("reads only the revision of a row no outbox write made", () => {
		expect(readRow(active.scores[0])).toEqual({ revision: 2 });
		expect(readRow(undefined)).toEqual({ revision: 0 });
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
