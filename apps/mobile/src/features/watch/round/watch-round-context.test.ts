import type { HoleScore } from "@fairway/core/round";
import { createWatchRevClock } from "./watch-context-rev";
import {
	contextFor,
	shouldSend,
	type WatchDistances,
	type WatchRoundSource,
	watchContext,
	watchRound,
} from "./watch-round-context";
import { createWatchContextSender } from "./watch-round-sender";

const source = (
	scores: HoleScore[] = [],
	extra: Partial<WatchRoundSource["round"]> = {},
): WatchRoundSource => ({
	round: {
		_id: "r1",
		format: "stroke",
		currentHoleIndex: 1,
		players: [{ playingHandicap: 2 }],
		...extra,
	},
	course: { name: "De Oosterhoutse" },
	holes: [
		{ ref: "1", par: 4, strokeIndex: 3 },
		{ ref: "2", par: 3, strokeIndex: 1 },
		{ ref: "3", par: 5, strokeIndex: 2 },
	],
	scores,
});

const distances = (over: Partial<WatchDistances> = {}): WatchDistances => ({
	roundId: "r1",
	holeIndex: 1,
	numbers: { front: 128.4, center: 141.6, back: 155.9 },
	at: 1000,
	onTee: false,
	...over,
});

describe("watchRound", () => {
	it("sends the optional centre adjustment in the same units as the measured distances", () => {
		const round = (playsMeters: number | null) =>
			watchRound(source(), {
				units: "yd",
				standing: null,
				distances: distances({ playsMeters }),
			});
		expect(round(150).distances).toMatchObject({ center: 155, playsLike: 164 });
		expect(round(null).distances).not.toHaveProperty("playsLike");
	});
	it("sends each hole with the owner's score, handicap strokes and no nulls", () => {
		const round = watchRound(
			source([
				{ holeIndex: 0, playerIndex: 0, strokes: 5, putts: 2 },
				{ holeIndex: 1, playerIndex: 0, nr: true },
				{ holeIndex: 2, playerIndex: 1, strokes: 4 },
			]),
			{ units: "m", standing: null, distances: null },
		);
		expect(round).toEqual({
			id: "r1",
			course: "De Oosterhoutse",
			holeIndex: 1,
			unit: "m",
			holes: [
				{ label: "1", par: 4, si: 3, received: 0, strokes: 5, putts: 2 },
				{ label: "2", par: 3, si: 1, received: 1, pickedUp: true },
				{ label: "3", par: 5, si: 2, received: 1 },
			],
		});
		expect(JSON.stringify(round)).not.toContain("null");
	});

	it("rounds distances in the phone's unit, only for the hole being played", () => {
		const opts = { units: "yd" as const, standing: null };
		const here = watchRound(source(), { ...opts, distances: distances() });
		expect(here.distances).toEqual({
			front: 140,
			center: 155,
			back: 170,
			at: 1000,
		});
		const other = watchRound(source(), {
			...opts,
			distances: distances({ holeIndex: 0 }),
		});
		expect(other.distances).toBeUndefined();
		const otherRound = watchRound(source(), {
			...opts,
			distances: distances({ roundId: "r2" }),
		});
		expect(otherRound.distances).toBeUndefined();
	});

	it("marks Stableford, the next-tee offer and a game's standing", () => {
		const round = watchRound(source([], { format: "stableford" }), {
			units: "m",
			standing: { title: "Eric 1 UP", sub: null },
			distances: distances({ onTee: true }),
		});
		expect(round.stableford).toBe(true);
		expect(round.onTee).toBe(true);
		expect(round.standing).toEqual({ title: "Eric 1 UP" });
	});

	it("gives no handicap strokes in a scramble", () => {
		const round = watchRound(source([], { format: "scramble" }), {
			units: "m",
			standing: null,
			distances: null,
		});
		expect(round.holes.map((h) => h.received)).toEqual([0, 0, 0]);
	});
});

describe("watchContext", () => {
	const round = watchRound(source(), {
		units: "m",
		standing: null,
		distances: null,
	});

	it("is none without a round", () => {
		expect(watchContext(null)).toEqual({ v: 1, state: "none" });
	});

	it("keeps the round finished on this phone for its summary", () => {
		expect(watchContext(round, true)).toMatchObject({
			state: "finished",
			round,
		});
		expect(watchContext(round)).toMatchObject({ state: "playing" });
	});
});

describe("shouldSend", () => {
	const at = (d?: Partial<WatchDistances>) =>
		watchContext(
			watchRound(source(), {
				units: "m",
				standing: null,
				distances: d ? distances(d) : null,
			}),
		);

	it("sends a hole or score change at once, moving distances at most every 5 s", () => {
		const first = { context: at({}), at: 0 };
		expect(shouldSend(null, at({}), 0)).toBe(true);
		expect(shouldSend(first, at({}), 100)).toBe(false);
		expect(
			shouldSend(first, at({ numbers: { front: 1, center: 2, back: 3 } }), 100),
		).toBe(false);
		expect(
			shouldSend(
				first,
				at({ numbers: { front: 1, center: 2, back: 3 } }),
				5000,
			),
		).toBe(true);
		expect(shouldSend(first, watchContext(null), 100)).toBe(true);
	});
});

describe("createWatchContextSender", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("drops a held distance once the context is back to what was sent", () => {
		let now = 0;
		const sent: unknown[] = [];
		const sender = createWatchContextSender((c) => sent.push(c), {
			now: () => now,
			intervalMs: 5000,
		});
		const ctx = (center: number) =>
			watchContext(
				watchRound(source(), {
					units: "m",
					standing: null,
					distances: distances({ numbers: { front: 1, center, back: 3 } }),
				}),
			);
		sender.push(ctx(100));
		now = 1000;
		sender.push(ctx(90));
		now = 2000;
		sender.push(ctx(100));
		jest.advanceTimersByTime(5000);
		expect(sent).toEqual([ctx(100)]);
	});

	it("holds back a moving distance and still sends the last one", () => {
		let now = 0;
		const sent: unknown[] = [];
		const sender = createWatchContextSender((c) => sent.push(c), {
			now: () => now,
			intervalMs: 5000,
		});
		const ctx = (center: number) =>
			watchContext(
				watchRound(source(), {
					units: "m",
					standing: null,
					distances: distances({ numbers: { front: 1, center, back: 3 } }),
				}),
			);
		sender.push(ctx(100));
		now = 1000;
		sender.push(ctx(90));
		now = 2000;
		sender.push(ctx(80));
		expect(sent).toHaveLength(1);
		now = 5000;
		jest.advanceTimersByTime(4000);
		expect(sent).toEqual([ctx(100), ctx(80)]);
		sender.stop();
	});
});

describe("watchContext revision", () => {
	it("carries the revision for a round, none without one", () => {
		const round = watchRound(source(), {
			units: "m",
			standing: null,
			distances: null,
		});
		expect(watchContext(round, false, 42)).toMatchObject({
			state: "playing",
			rev: 42,
		});
		expect(watchContext(round)).not.toHaveProperty("rev");
		expect(watchContext(null, false, 42)).toEqual({ v: 1, state: "none" });
	});

	it("sends a newer read of the same round at once", () => {
		const round = watchRound(source(), {
			units: "m",
			standing: null,
			distances: null,
		});
		const sent = { context: watchContext(round, false, 1), at: 0 };
		// Same values, read again after a save: the watch needs it to retire
		// the entry it keeps on top.
		expect(shouldSend(sent, watchContext(round, false, 2), 1)).toBe(true);
		expect(shouldSend(sent, watchContext(round, false, 1), 1)).toBe(false);
	});
});

describe("contextFor", () => {
	const read = (rev: number) => ({
		round: watchRound(source([{ holeIndex: 0, playerIndex: 0, strokes: 4 }]), {
			units: "m",
			standing: null,
			distances: null,
		}),
		rev,
	});
	/** The watch's rule (`ConfirmedEntry.isRetired`). */
	const retires = (context: ReturnType<typeof contextFor>, savedRev: number) =>
		"rev" in context && context.rev !== undefined && context.rev > savedRev;

	it("sends the round being read, with its revision", () => {
		expect(contextFor(read(10), null, null)).toMatchObject({
			state: "playing",
			rev: 10,
		});
	});

	it("keeps the finished round's read revision, so a later save stays (APP-1200)", () => {
		const next = createWatchRevClock(() => 1000);
		const preSave = read(next()); // read with the old score
		const saved = next(); // the "saved" answer the watch holds
		next(); // the round turns null when finished: a new read revision
		const context = contextFor(null, preSave, "r1");
		expect(context).toMatchObject({ state: "finished", rev: preSave.rev });
		expect(retires(context, saved)).toBe(false);
	});

	it("sends none once the last read is not the finished round", () => {
		expect(contextFor(null, read(1), "other")).toEqual({
			v: 1,
			state: "none",
		});
		expect(contextFor(null, null, "r1")).toEqual({ v: 1, state: "none" });
	});
});

describe("watchRound tee club (APP-2346)", () => {
	const teeClubs = {
		bag: [{ name: "Driver", _id: "c1" }, { name: "3w" }],
		start: (holeIndex: number) => ({
			startingClub: holeIndex === 2 ? "3w" : "Driver",
			startingClubMarked: holeIndex === 2,
			startingClubId: holeIndex === 2 ? null : "c1",
		}),
	};
	const round = (
		scores: HoleScore[] = [],
		extra: Partial<WatchRoundSource["round"]> = {},
	) =>
		watchRound(source(scores, extra), {
			units: "m",
			standing: null,
			distances: null,
			teeClubs,
		});

	it("sends the bag and the sheet's starting club on par 4 and 5, none on a par 3", () => {
		const r = round();
		expect(r.clubs).toEqual([{ name: "Driver", id: "c1" }, { name: "3w" }]);
		expect(r.holes[0].teeClub).toEqual({ name: "Driver", id: "c1" });
		expect(r.holes[1]).not.toHaveProperty("teeClub");
		expect(r.holes[2].teeClub).toEqual({ name: "3w", chosen: true });
	});

	it("sends the club stored with a result, and none when it has none", () => {
		const r = round([
			{
				holeIndex: 0,
				playerIndex: 0,
				strokes: 5,
				teeClub: "5w",
				teeClubId: "c5",
			} as HoleScore,
			{
				holeIndex: 2,
				playerIndex: 0,
				strokes: 6,
				teeClub: "Driver",
				teeClubDefault: true,
			} as HoleScore,
		]);
		expect(r.holes[0].teeClub).toEqual({ name: "5w", id: "c5", chosen: true });
		expect(r.holes[2].teeClub).toEqual({ name: "Driver" });
		const none = round([
			{ holeIndex: 0, playerIndex: 0, strokes: 5 } as HoleScore,
		]);
		expect(none.holes[0]).not.toHaveProperty("teeClub");
	});

	it("sends a club stored without a score, as the sheet opens it", () => {
		const r = round([
			{ holeIndex: 0, playerIndex: 0, teeClub: "5w" } as HoleScore,
		]);
		expect(r.holes[0].teeClub).toEqual({ name: "5w", chosen: true });
	});

	it("sends every club in the bag", () => {
		const bag = Array.from({ length: 31 }, (_, i) => ({ name: `Club ${i}` }));
		const r = watchRound(source(), {
			units: "m",
			standing: null,
			distances: null,
			teeClubs: { ...teeClubs, bag },
		});
		expect(r.clubs).toHaveLength(31);
		expect(r.clubs?.[30]).toEqual({ name: "Club 30" });
	});

	it("sends no club until its inputs load, and none in a scramble", () => {
		const loading = watchRound(source(), {
			units: "m",
			standing: null,
			distances: null,
		});
		expect(loading).not.toHaveProperty("clubs");
		expect(loading.holes[0]).not.toHaveProperty("teeClub");
		const scramble = round([], { format: "scramble" });
		expect(scramble).not.toHaveProperty("clubs");
		expect(scramble.holes[0]).not.toHaveProperty("teeClub");
	});
});
