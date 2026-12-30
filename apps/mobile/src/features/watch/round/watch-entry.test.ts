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

describe("tee club (APP-2346)", () => {
	const message = (fields: Record<string, unknown>) => ({
		kind: "score",
		roundId: "r1",
		holeIndex: 0,
		strokes: 5,
		...fields,
	});
	const owner = (
		fields: Record<string, unknown>,
		live: Partial<Parameters<typeof planWatchEntry>[1] & object> = {},
	) => {
		const plan = planWatchEntry(readWatchEntry(message(fields)), {
			...active,
			...live,
		});
		if (plan.action !== "saveHole") throw new Error(plan.action);
		return plan.args.scores[0];
	};

	it("reads the club, its bag id and whether it was chosen", () => {
		expect(
			readWatchEntry(
				message({
					teeClub: " 3w ",
					teeClubId: "c2",
					teeClubDefault: true,
					teeClubStart: true,
				}),
			),
		).toMatchObject({
			teeClub: { name: "3w", id: "c2", default: true, starting: true },
		});
		expect(
			readWatchEntry(message({ pickedUp: true, teeClub: "Driver" })),
		).toMatchObject({
			pickedUp: true,
			teeClub: { name: "Driver", default: false, starting: false },
		});
	});

	it.each([{ teeClub: "" }, { teeClub: "   " }, { teeClub: 3 }])(
		"drops a malformed club, never the score: %j",
		(fields) => {
			expect(readWatchEntry(message(fields))).toEqual({
				kind: "score",
				roundId: "r1",
				holeIndex: 0,
				strokes: 5,
				pickedUp: false,
			});
		},
	);

	it("forwards a starting club as the score sheet saves it untouched", () => {
		expect(
			owner({
				teeClub: "Driver",
				teeClubId: "c1",
				teeClubDefault: true,
				teeClubStart: true,
			}),
		).toEqual({
			playerIndex: 0,
			strokes: 5,
			nr: false,
			teeClub: "Driver",
			teeClubDefault: true,
			teeClubId: "c1",
		});
	});

	it("forwards a picked club as chosen", () => {
		expect(owner({ teeClub: "3w" })).toMatchObject({
			teeClub: "3w",
			teeClubDefault: null,
			teeClubId: null,
		});
	});

	it("sends no club when the watch sent none, so the stored one stays", () => {
		expect(owner({})).not.toHaveProperty("teeClub");
	});

	it("lets a starting club give way to a result stored since", () => {
		const scores = [
			{ holeIndex: 0, playerIndex: 0, strokes: 4, teeClub: "5w" },
		] as unknown as NonNullable<
			NonNullable<Parameters<typeof planWatchEntry>[1]>["scores"]
		>;
		expect(
			owner({ teeClub: "Driver", teeClubStart: true }, { scores }),
		).not.toHaveProperty("teeClub");
		// A club picked on the watch follows the score's own rule.
		expect(owner({ teeClub: "3w" }, { scores })).toMatchObject({
			teeClub: "3w",
		});
	});

	it("never sends a club on a par 3 or in a scramble", () => {
		const par3 = planWatchEntry(
			readWatchEntry(message({ holeIndex: 1, strokes: 3, teeClub: "Driver" })),
			active,
		);
		expect(
			par3.action === "saveHole" && par3.args.scores[0],
		).not.toHaveProperty("teeClub");
		expect(
			owner(
				{ teeClub: "Driver" },
				{ round: { ...active.round, format: "scramble" } },
			),
		).not.toHaveProperty("teeClub");
	});
});
