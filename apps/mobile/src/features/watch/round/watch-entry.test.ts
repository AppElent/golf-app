import { planWatchEntry, readWatchEntry } from "./watch-entry";

const active = {
	round: { _id: "r1", holeRefs: ["1", "2", "3"] },
	holes: [{ par: 4 }, { par: 3 }, { par: 5 }],
};

describe("readWatchEntry", () => {
	it("reads a score, a pick-up and a hole change", () => {
		expect(
			readWatchEntry({
				kind: "score",
				roundId: "r1",
				holeIndex: 0,
				strokes: 5,
				putts: 2,
			}),
		).toEqual({
			kind: "score",
			roundId: "r1",
			holeIndex: 0,
			strokes: 5,
			putts: 2,
			pickedUp: false,
		});
		expect(
			readWatchEntry({
				kind: "score",
				roundId: "r1",
				holeIndex: 0,
				pickedUp: true,
			}),
		).toEqual({ kind: "score", roundId: "r1", holeIndex: 0, pickedUp: true });
		expect(
			readWatchEntry({ kind: "hole", roundId: "r1", holeIndex: 2 }),
		).toEqual({
			kind: "hole",
			roundId: "r1",
			holeIndex: 2,
		});
	});

	it.each([
		{ kind: "score", roundId: "r1", holeIndex: 0 },
		{ kind: "score", roundId: "r1", holeIndex: 0, strokes: 0 },
		{ kind: "score", roundId: "r1", holeIndex: 0, strokes: 21 },
		{ kind: "score", roundId: "r1", holeIndex: 0, strokes: 4, putts: 5 },
		{ kind: "score", roundId: "r1", holeIndex: 0, strokes: 4.5 },
		{ kind: "score", roundId: "", holeIndex: 0, strokes: 4 },
		{ kind: "score", roundId: "r1", holeIndex: -1, strokes: 4 },
		{ kind: "shot", roundId: "r1", holeIndex: 0 },
	])("refuses %j", (message) => {
		expect(readWatchEntry(message)).toBeNull();
	});
});

describe("planWatchEntry", () => {
	const score = (fields: Record<string, unknown>) =>
		readWatchEntry({ kind: "score", roundId: "r1", holeIndex: 1, ...fields });

	it("saves the owner's strokes and putts with GIR derived", () => {
		expect(planWatchEntry(score({ strokes: 3, putts: 2 }), active)).toEqual({
			action: "saveHole",
			args: {
				roundId: "r1",
				holeIndex: 1,
				scores: [
					{ playerIndex: 0, strokes: 3, putts: 2, gir: true, nr: false },
				],
			},
		});
	});

	it("leaves putts and GIR alone when the watch entered no putts", () => {
		const plan = planWatchEntry(score({ strokes: 4 }), active);
		expect(plan).toMatchObject({
			args: { scores: [{ playerIndex: 0, strokes: 4, nr: false }] },
		});
		if (plan.action !== "saveHole") throw new Error("expected a save");
		expect(plan.args.scores[0]).not.toHaveProperty("putts");
		expect(plan.args.scores[0]).not.toHaveProperty("gir");
	});

	it("clears strokes and putts on a pick-up", () => {
		expect(planWatchEntry(score({ pickedUp: true }), active)).toMatchObject({
			args: {
				scores: [
					{ playerIndex: 0, strokes: null, putts: null, gir: null, nr: true },
				],
			},
		});
	});

	it("moves the round's hole", () => {
		expect(
			planWatchEntry(
				readWatchEntry({ kind: "hole", roundId: "r1", holeIndex: 2 }),
				active,
			),
		).toEqual({
			action: "setCurrentHole",
			args: { roundId: "r1", holeIndex: 2 },
		});
	});

	it("waits while the round loads and rejects a round that is gone", () => {
		expect(planWatchEntry(score({ strokes: 4 }), undefined)).toEqual({
			action: "retry",
		});
		expect(planWatchEntry(score({ strokes: 4 }), null)).toEqual({
			action: "reject",
		});
		expect(
			planWatchEntry(score({ strokes: 4 }), {
				...active,
				round: { ...active.round, _id: "r2" },
			}),
		).toEqual({ action: "reject" });
		expect(
			planWatchEntry(
				readWatchEntry({
					kind: "score",
					roundId: "r1",
					holeIndex: 3,
					strokes: 4,
				}),
				active,
			),
		).toEqual({ action: "reject" });
		expect(planWatchEntry(null, active)).toEqual({ action: "reject" });
	});
});

describe("planWatchEntry edge cases", () => {
	const entry = {
		kind: "score" as const,
		roundId: "r1",
		holeIndex: 2,
		strokes: 4,
		putts: 2,
		pickedUp: false,
	};
	it("rejects a hole the phone has no data for rather than guess its par", () => {
		expect(
			planWatchEntry(entry, { ...active, holes: active.holes.slice(0, 2) }),
		).toEqual({ action: "reject" });
	});
});
