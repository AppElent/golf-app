import { scoreEn, scoreNl } from "../../../i18n/messages/score";
import {
	draftUpdate,
	fewerPutts,
	flightDetail,
	flightQuickStrokes,
	initialDrafts,
	isOtherResult,
	longestResult,
	ownerQuickStrokes,
	pickStrokes,
	pickTeeClub,
	pickTeeShot,
	quickScoreLabel,
	resultBadge,
	type ScoreDraft,
	sheetDrafts,
	sheetUpdates,
	startingTeeClub,
	stepOther,
	teeClubChoices,
	teeClubHistory,
	teeShotMark,
	teeShotOf,
} from "./score-model";

const draft = (over: Partial<ScoreDraft> = {}): ScoreDraft => ({
	strokes: 4,
	putts: null,
	fir: null,
	firMiss: null,
	girMiss: null,
	bunker: false,
	penalties: 0,
	nr: false,
	teeClub: null,
	teeClubDefault: false,
	teeClubId: null,
	...over,
});

const owner = (par = 4) => ({ par, owner: true, stored: undefined });
const guest = { par: 4, owner: false, stored: undefined };

describe("initialDrafts", () => {
	it("starts the owner at par and the others without a score", () => {
		const drafts = initialDrafts(
			[{ holeIndex: 1, playerIndex: 0, strokes: 9 }],
			2,
			2,
			4,
		);
		expect(drafts).toEqual([draft(), draft({ strokes: null })]);
	});

	it("shows a stored result again", () => {
		const stored = {
			strokes: 6,
			putts: 2,
			fir: false,
			firMiss: "right" as const,
			girMiss: "short" as const,
			bunker: true,
			penalties: 1,
			nr: false,
			teeClub: "3w",
			teeClubId: "c1",
		};
		expect(
			initialDrafts([{ holeIndex: 2, playerIndex: 0, ...stored }], 2, 1, 4),
		).toEqual([{ ...stored, teeClubDefault: false }]);
	});
});

it("starts every side empty without a par, as in a scramble", () => {
	expect(initialDrafts([], 0, 2).map((d) => d.strokes)).toEqual([null, null]);
});

describe("one-tap scores", () => {
	it("offers birdie to triple and birdie to double, never below one", () => {
		expect(ownerQuickStrokes(4)).toEqual([3, 4, 5, 6, 7]);
		expect(flightQuickStrokes(4)).toEqual([3, 4, 5, 6]);
		expect(flightQuickStrokes(1)).toEqual([1, 2, 3]);
	});

	it("leaves any other result to the ⋯ button", () => {
		expect(isOtherResult(draft({ strokes: 7 }), 4)).toBe(true);
		expect(isOtherResult(draft({ strokes: 2 }), 4)).toBe(true);
		expect(isOtherResult(draft({ strokes: 6 }), 4)).toBe(false);
		expect(isOtherResult(draft({ strokes: null }), 4)).toBe(false);
		expect(isOtherResult(draft({ nr: true }), 4)).toBe(true);
	});

	it("steps from the buttons' edges when there is no score", () => {
		expect(stepOther(draft({ strokes: null }), 4, 1)).toBe(7);
		expect(stepOther(draft({ strokes: null }), 4, -1)).toBe(2);
		expect(stepOther(draft({ strokes: 8 }), 4, 1)).toBe(9);
		expect(stepOther(draft({ strokes: 1 }), 4, -1)).toBe(1);
	});

	it("brings back a picked-up player's score before stepping it", () => {
		expect(stepOther(draft({ strokes: 8, nr: true }), 4, 1)).toBe(8);
		expect(stepOther(draft({ strokes: 8, nr: true }), 4, -1)).toBe(8);
		expect(stepOther(draft({ strokes: null, nr: true }), 4, 1)).toBe(7);
	});
});

describe("tee shot", () => {
	it("sets the miss side with a missed fairway only, and clears on a second tap", () => {
		const left = { ...draft(), ...pickTeeShot(draft(), "left") };
		expect(left).toMatchObject({ fir: false, firMiss: "left" });
		expect(teeShotOf(left)).toBe("left");
		const hit = { ...left, ...pickTeeShot(left, "fairway") };
		expect(hit).toMatchObject({ fir: true, firMiss: null });
		expect(pickTeeShot(hit, "fairway")).toEqual({ fir: null, firMiss: null });
	});

	it("keeps an older miss without a side when nothing is tapped", () => {
		const old = draft({ fir: false });
		expect(teeShotOf(old)).toBeNull();
		expect(draftUpdate(old, owner())).toMatchObject({
			fir: false,
			firMiss: null,
			girMiss: null,
		});
	});
});

describe("draftUpdate", () => {
	it("derives GIR when putts are known", () => {
		expect(draftUpdate(draft({ putts: 2 }), owner())).toMatchObject({
			gir: true,
		});
		expect(draftUpdate(draft({ strokes: 5, putts: 2 }), owner())).toMatchObject(
			{ gir: false },
		);
		expect(
			draftUpdate(draft({ strokes: 5, putts: 2 }), owner(5)),
		).toMatchObject({ gir: true });
	});

	it("leaves GIR alone without putts and clears it on a picked-up hole", () => {
		expect(draftUpdate(draft(), owner())).not.toHaveProperty("gir");
		expect(draftUpdate(draft({ nr: true }), owner())).toMatchObject({
			nr: true,
			gir: null,
		});
		expect(draftUpdate(draft({ putts: 2, nr: true }), owner())).toMatchObject({
			gir: null,
		});
	});

	it("saves every owner field, with null to clear", () => {
		expect(draftUpdate(draft({ putts: 2, bunker: true }), owner())).toEqual({
			strokes: 4,
			putts: 2,
			fir: null,
			firMiss: null,
			girMiss: null,
			bunker: true,
			penalties: 0,
			nr: false,
			teeClub: null,
			teeClubDefault: null,
			teeClubId: null,
			gir: true,
		});
	});

	it("saves only the score of another player, and nothing before one", () => {
		expect(draftUpdate(draft({ strokes: 5 }), guest)).toEqual({
			strokes: 5,
			nr: false,
		});
		expect(draftUpdate(draft({ strokes: null }), guest)).toBeNull();
		expect(draftUpdate(draft({ strokes: null, nr: true }), guest)).toEqual({
			nr: true,
		});
	});

	it("undoes a stored pick-up that has no strokes", () => {
		const [stored] = initialDrafts(
			[{ holeIndex: 0, playerIndex: 1, nr: true }],
			0,
			2,
			4,
		).slice(1);
		expect(
			draftUpdate(
				{ ...stored, nr: false },
				{ ...guest, stored: { holeIndex: 0, playerIndex: 1, nr: true } },
			),
		).toEqual({ nr: false });
	});
});

describe("tapping a score off (APP-894)", () => {
	it("clears a guest's selected score, and picks any other", () => {
		expect(pickStrokes(draft({ strokes: 5 }), 5)).toEqual({
			strokes: null,
			nr: false,
		});
		expect(pickStrokes(draft({ strokes: 5 }), 4)).toEqual({
			strokes: 4,
			nr: false,
		});
		// A picked-up player's old score is not the selected one.
		expect(pickStrokes(draft({ strokes: 5, nr: true }), 5)).toEqual({
			strokes: 5,
			nr: false,
		});
	});

	it("clears the stored score on save, and stores nothing before one", () => {
		const off = draft({ strokes: null });
		expect(
			draftUpdate(off, {
				...guest,
				stored: { holeIndex: 0, playerIndex: 1, strokes: 5 },
			}),
		).toEqual({ strokes: null, nr: false });
		expect(draftUpdate(off, guest)).toBeNull();
	});

	it("takes putts back to empty below zero", () => {
		expect([2, 1, 0].map(fewerPutts)).toEqual([1, 0, null]);
		expect(
			draftUpdate(draft(), {
				...owner(),
				stored: {
					holeIndex: 0,
					playerIndex: 0,
					strokes: 4,
					putts: 2,
					gir: true,
				},
			}),
		).toMatchObject({ putts: null, gir: null });
	});
});

describe("a hand-set GIR without putts (APP-894)", () => {
	const stored = { holeIndex: 0, playerIndex: 0, strokes: 4, gir: true };

	it("goes with a stroke correction", () => {
		expect(
			draftUpdate(draft({ strokes: 6 }), { ...owner(), stored }),
		).toMatchObject({ strokes: 6, gir: null });
		expect(
			draftUpdate(draft({ strokes: 6, putts: 2 }), { ...owner(), stored }),
		).toMatchObject({ gir: false });
	});

	it("stays when the strokes do", () => {
		expect(draftUpdate(draft(), { ...owner(), stored })).not.toHaveProperty(
			"gir",
		);
	});
});

describe("another device scoring while the sheet is open (APP-894)", () => {
	const opened = [
		{ holeIndex: 0, playerIndex: 0, strokes: 4 },
		{ holeIndex: 0, playerIndex: 1, strokes: 5 },
		{ holeIndex: 0, playerIndex: 2, strokes: 5 },
	];
	const now = [opened[0], { ...opened[1], nr: true }, opened[2]];
	const sheet = { holeIndex: 0, par: 4, teams: false };
	const live = initialDrafts(now, 0, 3, 4);

	it("leaves a guest picked up there alone, and shows it", () => {
		const edits = { 0: draft({ strokes: 5 }) };
		expect(
			sheetUpdates(live, edits, now, sheet).map((u) => u.playerIndex),
		).toEqual([0]);
		expect(sheetDrafts(live, edits)[1].nr).toBe(true);
	});

	it("saves the guests changed here", () => {
		const edits = { 2: draft({ strokes: 6 }) };
		expect(sheetUpdates(live, edits, now, sheet)).toEqual([
			{ playerIndex: 2, strokes: 6, nr: false },
		]);
	});

	it("saves only the fields changed here (APP-924)", () => {
		const opened = [{ holeIndex: 0, playerIndex: 0, strokes: 6, putts: 2 }];
		const live = initialDrafts(opened, 0, 1, 4);
		expect(sheetUpdates(live, { 0: { putts: 1 } }, opened, sheet)).toEqual([
			{ playerIndex: 0, putts: 1, gir: false },
		]);
		expect(
			sheetUpdates(live, { 0: { fir: true, firMiss: null } }, opened, sheet),
		).toEqual([{ playerIndex: 0, fir: true, firMiss: null }]);
		expect(sheetUpdates(live, { 0: { bunker: true } }, opened, sheet)).toEqual([
			{ playerIndex: 0, bunker: true },
		]);
	});

	it("enters the par shown when the owner undoes a pick-up without strokes", () => {
		const opened = [{ holeIndex: 0, playerIndex: 0, nr: true }];
		const live = initialDrafts(opened, 0, 2, 4);
		expect(live[0].strokes).toBe(4);
		expect(sheetUpdates(live, { 0: { nr: false } }, opened, sheet)).toEqual([
			expect.objectContaining({ playerIndex: 0, strokes: 4, nr: false }),
		]);
	});

	it("marks the owner's untouched starting par (APP-925)", () => {
		const live = initialDrafts([], 0, 2, 4);
		expect(sheetUpdates(live, { 0: { putts: 2 } }, [], sheet)).toEqual([
			{
				playerIndex: 0,
				startingPar: true,
				strokes: 4,
				nr: false,
				putts: 2,
				gir: true,
			},
		]);
		// Entered here, par is a score like any other.
		expect(
			sheetUpdates(live, { 0: { strokes: 4, nr: false } }, [], sheet),
		).toEqual([{ playerIndex: 0, strokes: 4, nr: false }]);
		// A guest is never marked.
		expect(
			sheetUpdates(live, { 1: { strokes: 5, nr: false } }, [], sheet),
		).toEqual([
			{ playerIndex: 0, startingPar: true, strokes: 4, nr: false },
			{ playerIndex: 1, strokes: 5, nr: false },
		]);
	});

	it("gives a scramble's teams no owner stats", () => {
		expect(
			sheetUpdates([], { 0: draft() }, [], { ...sheet, teams: true }),
		).toEqual([{ playerIndex: 0, strokes: 4, nr: false }]);
	});
});

describe("resultBadge", () => {
	const badge = (over: Partial<ScoreDraft>, stableford = false) =>
		resultBadge({
			draft: draft(over),
			par: 4,
			received: 1,
			stableford,
			copy: scoreEn,
		});

	it("shows what counts in a game: net and points", () => {
		const badge = (strokes: number, received: number, points: number | null) =>
			resultBadge({
				draft: draft({ strokes }),
				par: 4,
				received,
				stableford: false,
				game: { points },
				copy: scoreEn,
			});
		expect(badge(5, 1, 4)).toBe("Bogey · net 4 · 4 pt");
		expect(badge(4, 0, null)).toBe("Par");
	});

	it("names the result with its difference", () => {
		expect(badge({ strokes: 1 })).toBe("Albatross · −3");
		expect(badge({ strokes: 3 })).toBe("Birdie · −1");
		expect(badge({ strokes: 4 })).toBe("Par");
		expect(badge({ strokes: 5 })).toBe("Bogey · +1");
		expect(badge({ strokes: 8 })).toBe("+4");
		expect(badge({ nr: true })).toBe("Picked up");
	});

	it("shows points in Stableford", () => {
		expect(badge({ strokes: 6 }, true)).toBe("Double bogey · 1 pt");
		expect(badge({ strokes: 4 }, true)).toBe("Par · 3 pt");
		expect(badge({ nr: true }, true)).toBe("Picked up · 0 pt");
	});
});

describe("longestResult", () => {
	const games = [
		{},
		{ stableford: true },
		{ game: { points: null } },
		{ game: { points: 0 } },
	];

	it.each([
		["English", scoreEn],
		["Dutch", scoreNl],
	])("is as long as any result of the hole in %s", (_, copy) => {
		for (const over of games)
			for (const par of [3, 4, 5])
				for (const received of [0, 1, 2]) {
					const context = { par, received, stableford: false, copy, ...over };
					const longest = longestResult(context).length;
					for (let strokes = 1; strokes <= 15; strokes++)
						for (const nr of [false, true])
							expect(
								resultBadge({ ...context, draft: { strokes, nr } }).length,
							).toBeLessThanOrEqual(longest);
				}
	});

	it("is the double bogey with everything a game adds", () => {
		expect(
			longestResult({
				par: 5,
				received: 1,
				stableford: false,
				game: { points: 0 },
				copy: scoreNl,
			}),
		).toBe("Dubbel bogey · netto 6 · 0 pt");
	});
});

describe("flightDetail", () => {
	const detail = (
		over: Partial<ScoreDraft>,
		received = 1,
		stableford = false,
	) =>
		flightDetail({
			draft: draft(over),
			par: 4,
			received,
			stableford,
			copy: scoreEn,
			strokesLabel: "+1 stroke",
		});

	it("shows the strokes received, then net or points", () => {
		expect(detail({ strokes: null })).toBe("+1 stroke");
		expect(detail({ strokes: 5 })).toBe("+1 stroke · net 4");
		expect(detail({ strokes: 5 }, 1, true)).toBe("+1 stroke · 2\u00a0pt");
		expect(detail({ nr: true })).toBe("+1 stroke · Picked up");
	});

	it("leaves out net without strokes received", () => {
		expect(detail({ strokes: 5 }, 0)).toBe("");
		expect(detail({ strokes: 5 }, 0, true)).toBe("1\u00a0pt");
	});
});

describe("tee club (APP-1320)", () => {
	it("starts on the first marked club, else the usual one, else Driver", () => {
		const bag = [
			{ name: "1W", carryMeters: 230 },
			{ name: "3w", carryMeters: 210 },
		];
		expect(startingTeeClub({ teeMark: { club: "3w" }, usual: "5w", bag })).toBe(
			"3w",
		);
		// A tee mark without a club falls through.
		expect(startingTeeClub({ teeMark: {}, usual: "5w", bag })).toBe("5w");
		// The longest club stands in for Driver, whatever the bag calls it.
		expect(startingTeeClub({ teeMark: undefined, usual: null, bag })).toBe(
			"1W",
		);
		expect(startingTeeClub({ teeMark: undefined, usual: null, bag: [] })).toBe(
			"Driver",
		);
	});

	it("starts a new owner score on a par 4 or 5 with the starting club", () => {
		const [own, guestDraft] = initialDrafts([], 0, 2, 4, "3w");
		expect(own.teeClub).toBe("3w");
		expect(guestDraft.teeClub).toBeNull();
		expect(initialDrafts([], 0, 1, 3, "3w")[0].teeClub).toBeNull();
		// Par 6 records the tee shot but no club.
		expect(initialDrafts([], 0, 1, 6, "3w")[0].teeClub).toBeNull();
	});

	it("counts finished rounds without this one, and this round's other holes by save time", () => {
		const finished = [
			{ club: "3w", at: 10, roundId: "old" },
			// A correction of this round finds it among the finished ones too.
			{ club: "5w", at: 20, roundId: "r1" },
		];
		const scores = [
			{ holeIndex: 0, playerIndex: 0, teeClub: "5w", updatedAt: 20 },
			{ holeIndex: 1, playerIndex: 0, teeClub: "Driver", updatedAt: 30 },
			{ holeIndex: 1, playerIndex: 1, teeClub: "7i", updatedAt: 40 },
			// Queued: the outbox gives it the time it was queued.
			{ holeIndex: 2, playerIndex: 0, teeClub: "3w", updatedAt: 50 },
			// The starting club saved untouched is no choice (APP-2344).
			{
				holeIndex: 3,
				playerIndex: 0,
				teeClub: "Driver",
				teeClubDefault: true,
				updatedAt: 60,
			},
		];
		expect(
			teeClubHistory(finished, scores, { roundId: "r1", holeIndex: 1 }),
		).toEqual([
			{ club: "3w", at: 10, roundId: "old" },
			{ club: "5w", at: 20 },
			{ club: "3w", at: 50 },
		]);
	});

	it("counts a club renamed in the bag since under its name now (APP-2344)", () => {
		const bag = [{ _id: "c1", name: "3 Wood" }];
		expect(
			teeClubHistory(
				[{ club: "3w", clubId: "c1", at: 10, roundId: "old" }],
				[
					{
						holeIndex: 0,
						playerIndex: 0,
						teeClub: "3w",
						teeClubId: "c1",
						updatedAt: 20,
					},
					// Gone from the bag: its saved name.
					{
						holeIndex: 2,
						playerIndex: 0,
						teeClub: "2i",
						teeClubId: "c9",
						updatedAt: 30,
					},
				],
				{ roundId: "r1", holeIndex: 1 },
				bag,
			),
		).toEqual([
			{ club: "3 Wood", at: 10, roundId: "old" },
			{ club: "3 Wood", at: 20 },
			{ club: "2i", at: 30 },
		]);
	});

	it("opens a stored result with its saved club, or without one", () => {
		const stored = [{ holeIndex: 0, playerIndex: 0, strokes: 5 }];
		expect(initialDrafts(stored, 0, 1, 4, "3w")[0].teeClub).toBeNull();
		expect(
			initialDrafts([{ ...stored[0], teeClub: "5w" }], 0, 1, 4, "3w")[0]
				.teeClub,
		).toBe("5w");
	});

	it("saves the club shown with the starting par, untouched too", () => {
		const live = initialDrafts([], 0, 1, 4, "Driver");
		expect(
			sheetUpdates(live, {}, [], { holeIndex: 0, par: 4, teams: false }),
		).toEqual([
			{
				playerIndex: 0,
				startingPar: true,
				strokes: 4,
				nr: false,
				teeClub: "Driver",
				teeClubDefault: true,
				teeClubId: null,
			},
		]);
	});

	it("saves a club the golfer picked or marked as chosen (APP-2344)", () => {
		const opts = { holeIndex: 0, par: 4, teams: false };
		const live = initialDrafts([], 0, 1, 4, "Driver");
		expect(
			sheetUpdates(
				live,
				{ 0: { teeClub: "3w", teeClubDefault: false } },
				[],
				opts,
			),
		).toEqual([
			{
				playerIndex: 0,
				startingPar: true,
				strokes: 4,
				nr: false,
				teeClub: "3w",
				teeClubDefault: null,
				teeClubId: null,
			},
		]);
		// Picking the club already shown confirms it too.
		expect(
			sheetUpdates(
				live,
				{ 0: { teeClub: "Driver", teeClubDefault: false } },
				[],
				opts,
			)[0].teeClubDefault,
		).toBeNull();
		// The club of the tee shot marked on the hole was chosen there.
		const marked = initialDrafts([], 0, 1, 4, "5w", true);
		expect(marked[0].teeClubDefault).toBe(false);
		expect(sheetUpdates(marked, {}, [], opts)[0].teeClubDefault).toBeNull();
	});

	it("opens a stored starting club as still not chosen (APP-2344)", () => {
		const scores = [
			{
				holeIndex: 0,
				playerIndex: 0,
				strokes: 4,
				teeClub: "Driver",
				teeClubDefault: true,
			},
		];
		const live = initialDrafts(scores, 0, 1, 4, "3w");
		expect(live[0]).toMatchObject({ teeClub: "Driver", teeClubDefault: true });
		// Another edit leaves the club and its mark as stored.
		expect(
			sheetUpdates(live, { 0: { putts: 2 } }, scores, {
				holeIndex: 0,
				par: 4,
				teams: false,
			}),
		).toEqual([{ playerIndex: 0, putts: 2, gir: true }]);
	});

	it("picks a club with its bag id, and keeps the id of the club shown (APP-2344)", () => {
		const stored = { teeClub: "3w", teeClubId: "c1" };
		// Renamed in the bag since: confirming the club shown keeps it that club.
		expect(pickTeeClub(stored, { name: "3w" })).toEqual({
			teeClub: "3w",
			teeClubDefault: false,
			teeClubId: "c1",
		});
		expect(pickTeeClub(stored, { name: "3 Wood", _id: "c1" }).teeClubId).toBe(
			"c1",
		);
		// Two clubs of one name: the one picked.
		expect(pickTeeClub(stored, { name: "Hybrid", _id: "c3" }).teeClubId).toBe(
			"c3",
		);
		// Another bag club now holding the saved name, or one of two clubs of
		// one name: the club picked, never the stored id.
		expect(pickTeeClub(stored, { name: "3w", _id: "c2" }).teeClubId).toBe("c2");
		expect(
			pickTeeClub(
				{ teeClub: "Hybrid", teeClubId: "c2" },
				{ name: "Hybrid", _id: "c3" },
			).teeClubId,
		).toBe("c3");
		// A default club of the picker has no id: the server finds it by name.
		expect(pickTeeClub(stored, { name: "Driver" }).teeClubId).toBeNull();
		// The starting club shown without an id takes the bag's.
		expect(
			pickTeeClub({ teeClub: "3w", teeClubId: null }, { name: "3w", _id: "c1" })
				.teeClubId,
		).toBe("c1");
		expect(pickTeeClub(stored, null)).toEqual({
			teeClub: null,
			teeClubDefault: false,
			teeClubId: null,
		});
	});

	it("confirms a stored starting club renamed since as the same club (APP-2344)", () => {
		const scores = [
			{
				holeIndex: 0,
				playerIndex: 0,
				strokes: 4,
				teeClub: "3w",
				teeClubId: "c1",
				teeClubDefault: true,
			},
		];
		const live = initialDrafts(scores, 0, 1, 4);
		const edit = pickTeeClub(live[0], { name: "3w" });
		expect(
			sheetUpdates(live, { 0: edit }, scores, {
				holeIndex: 0,
				par: 4,
				teams: false,
			}),
		).toEqual([
			{
				playerIndex: 0,
				teeClub: "3w",
				teeClubDefault: null,
				teeClubId: "c1",
			},
		]);
	});

	it("clears a stored club with No club, and keeps it otherwise", () => {
		const scores = [
			{ holeIndex: 0, playerIndex: 0, strokes: 4, teeClub: "Driver" },
		];
		const live = initialDrafts(scores, 0, 1, 4, "3w");
		const opts = { holeIndex: 0, par: 4, teams: false };
		expect(sheetUpdates(live, { 0: { teeClub: null } }, scores, opts)).toEqual([
			{ playerIndex: 0, teeClub: null, teeClubDefault: null, teeClubId: null },
		]);
		expect(sheetUpdates(live, { 0: { putts: 2 } }, scores, opts)).toEqual([
			{ playerIndex: 0, putts: 2, gir: true },
		]);
	});

	it("offers the bag, and a stored club no longer in it first", () => {
		const bag = [{ name: "Driver" }, { name: "3w" }];
		const names = (choices: { name: string; checked: boolean }[]) =>
			choices.map((c) => (c.checked ? `[${c.name}]` : c.name));
		expect(names(teeClubChoices(bag, "driver"))).toEqual(["[Driver]", "3w"]);
		expect(names(teeClubChoices(bag, "Old 2i"))).toEqual([
			"[Old 2i]",
			"Driver",
			"3w",
		]);
		expect(names(teeClubChoices(bag, null))).toEqual(["Driver", "3w"]);
	});

	it("checks the bag club of the stored id, renamed or sharing a name (APP-2344)", () => {
		const bag = [
			{ _id: "c1", name: "3 Wood" },
			{ _id: "c2", name: "Hybrid" },
			{ _id: "c3", name: "Hybrid" },
		];
		const checked = (club: string, id: string | null) =>
			teeClubChoices(bag, club, id).flatMap((c) =>
				c.checked ? [c._id ?? c.name] : [],
			);
		expect(checked("3w", "c1")).toEqual(["c1"]);
		expect(checked("Hybrid", "c3")).toEqual(["c3"]);
		// A shared name without an id checks neither club, only the saved name.
		expect(
			teeClubChoices(bag, "Hybrid").flatMap((c) =>
				c.checked ? [c._id ?? c.name] : [],
			),
		).toEqual(["Hybrid"]);
		// A club gone from the bag stays, checked, by its saved name.
		expect(teeClubChoices(bag, "2i", "c9")[0]).toEqual({
			name: "2i",
			checked: true,
		});
	});

	it("starts with the bag club's id, so a rename before the save keeps it (APP-2344)", () => {
		const live = initialDrafts([], 0, 1, 4, "3w", false, "c1");
		expect(live[0]).toMatchObject({
			teeClub: "3w",
			teeClubDefault: true,
			teeClubId: "c1",
		});
		// Confirmed while offline: the queued save names the club by id.
		const edit = pickTeeClub(live[0], { name: "3w" });
		expect(
			sheetUpdates(live, { 0: edit }, [], {
				holeIndex: 0,
				par: 4,
				teams: false,
			}),
		).toEqual([
			{
				playerIndex: 0,
				startingPar: true,
				strokes: 4,
				nr: false,
				teeClub: "3w",
				teeClubDefault: null,
				teeClubId: "c1",
			},
		]);
	});

	it("reads a quick score with its name", () => {
		expect(quickScoreLabel(5, 4, scoreEn)).toBe("5, Bogey");
		expect(quickScoreLabel(4, 4, scoreNl)).toBe("4, Par");
		expect(quickScoreLabel(9, 4, scoreEn)).toBe("9");
	});
});

describe("teeShotMark", () => {
	const tee = { lat: 52, lng: 5 };
	const spots = (...points: { lat: number; lng: number }[]) => ({
		spots: points,
		areas: [],
	});
	// About 11 m per 0.0001 degree of latitude.
	const at = (northMeters: number, markedAt: number, club: string) => ({
		position: { lat: 52 + northMeters / 111_200, lng: 5 },
		markedAt,
		club,
	});

	it("takes the earliest mark near one of the hole's tees", () => {
		const approach = at(250, 1, "7i");
		const teeShot = at(10, 2, "Driver");
		expect(teeShotMark([approach, teeShot], spots(tee))?.club).toBe("Driver");
	});

	it("names no tee shot when only an approach is marked (APP-2262)", () => {
		expect(teeShotMark([at(250, 1, "7i")], spots(tee))).toBeUndefined();
	});

	it("counts a forward tee of the hole too", () => {
		const forward = { lat: 52 + 120 / 111_200, lng: 5 };
		expect(teeShotMark([at(125, 1, "3w")], spots(tee, forward))?.club).toBe(
			"3w",
		);
	});

	it("counts a mark within reach of a tee area's edge", () => {
		// A 100 m long tee area north of the tee; the mark is 40 m past its end.
		const end = 100 / 111_200;
		const area = [
			{ lat: 52, lng: 4.9999 },
			{ lat: 52, lng: 5.0001 },
			{ lat: 52 + end, lng: 5.0001 },
			{ lat: 52 + end, lng: 4.9999 },
		];
		expect(
			teeShotMark([at(140, 1, "3w")], { spots: [], areas: [area] })?.club,
		).toBe("3w");
	});

	it("takes the earliest mark on a hole without tees", () => {
		expect(
			teeShotMark([at(250, 3, "7i"), at(400, 2, "PW")], spots())?.club,
		).toBe("PW");
	});
});
