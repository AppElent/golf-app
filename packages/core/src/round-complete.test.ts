import { describe, expect, it } from "vitest";
import {
	type BestRound,
	canQualify,
	cleanMarker,
	indexChange,
	MARKER_NAME_MAX,
	personalBests,
	qualifyingLines,
} from "./round-complete";

/** A round of par 4s with these strokes (null = picked up) and putts. */
function round(
	strokes: (number | null)[],
	{
		courseId = "c1",
		teeId = "t1",
		putts,
		firstRef = 1,
	}: {
		courseId?: string;
		teeId?: string;
		putts?: number[];
		firstRef?: number;
	} = {},
): BestRound {
	return {
		courseId,
		teeId,
		holes: strokes.map((s, i) => ({
			ref: String(firstRef + i),
			par: 4,
			strokes: s,
			putts: putts?.[i],
			played: s !== undefined,
		})),
	};
}

const nineOf = (n: number) => Array.from({ length: 9 }, () => n);
const eighteenOf = (n: number) => Array.from({ length: 18 }, () => n);

describe("personalBests", () => {
	it("finds a best 18 ever, and none without an earlier 18 to beat", () => {
		const now = round(eighteenOf(5));
		expect(personalBests(now, [])).toEqual([]);
		expect(
			personalBests(now, [round(eighteenOf(6), { courseId: "c2" })]),
		).toEqual([
			{ kind: "bestEver", holeCount: 18, strokes: 90, previous: 108 },
		]);
	});

	it("finds a best 9 ever against complete 9-hole rounds only", () => {
		const now = round(nineOf(5));
		const picked = round([...nineOf(4).slice(0, 8), null]);
		expect(personalBests(now, [picked])).toEqual([]);
		expect(personalBests(now, [picked, round(nineOf(6))])).toEqual([
			{ kind: "bestEver", holeCount: 9, strokes: 45, previous: 54 },
		]);
	});

	it("never counts a tie as a best", () => {
		expect(personalBests(round(nineOf(5)), [round(nineOf(5))])).toEqual([]);
	});

	it("finds a best on this course and tee when it is not the best ever", () => {
		const now = round(nineOf(5));
		const elsewhere = round(nineOf(4), { courseId: "c2" });
		const here = round(nineOf(6));
		const otherTee = round(nineOf(3), { teeId: "t2" });
		expect(personalBests(now, [elsewhere, here, otherTee])).toEqual([
			{ kind: "bestOnTee", strokes: 45, previous: 54 },
		]);
	});

	it("compares the same holes only for the course and tee", () => {
		const back = round(nineOf(5), { firstRef: 10 });
		const front = round(nineOf(6));
		const best = round(nineOf(3), { courseId: "c9" });
		expect(personalBests(back, [front, best])).toEqual([]);
	});

	it("finds the first eagle ever, and not a second one", () => {
		const now = round([2, ...nineOf(5).slice(1)]);
		expect(personalBests(now, [])).toEqual([{ kind: "firstEagle", ref: "1" }]);
		const before = round([5, 2, ...nineOf(5).slice(2)], { courseId: "c2" });
		expect(personalBests(now, [before])).toEqual([]);
	});

	it("finds the fewest putts over complete rounds of the same length", () => {
		const now = round(nineOf(5), { putts: nineOf(1) });
		const more = round(nineOf(4), { putts: nineOf(2) });
		const partial = round(nineOf(4), { putts: [0, 0, 0] });
		expect(personalBests(now, [more, partial])).toEqual([
			{ kind: "fewestPutts", putts: 9, previous: 18 },
		]);
	});

	it("finds a first birdie on a hole played before, once per hole", () => {
		const now = round([3, 3, 6, 6, 6, 6, 6, 6, 6]);
		const before = round([4, 3, 5, 5, 5, 5, 5, 5, 5]);
		expect(personalBests(now, [before])).toEqual([
			{ kind: "firstBirdieOnHole", ref: "1" },
		]);
		// A hole never played before is a first visit, not a first birdie.
		expect(personalBests(now, [round(nineOf(5), { courseId: "c2" })])).toEqual(
			[],
		);
	});

	it("does not take a hole left unplayed as an earlier visit", () => {
		const now = round([3, 4, 4, 4, 4, 4, 4, 4, 4]);
		const nine = round(nineOf(5));
		const before = {
			...nine,
			holes: nine.holes.map((h, i) =>
				i === 0 ? { ...h, strokes: null, played: false } : h,
			),
		};
		expect(personalBests(now, [before])).toEqual([]);
	});

	it("keeps the three most telling", () => {
		const now = round([2, 3, 3, 3, 4, 4, 4, 4, 4], { putts: nineOf(1) });
		const before = round(nineOf(5), { putts: nineOf(2) });
		expect(personalBests(now, [before]).map((b) => b.kind)).toEqual([
			"bestEver",
			"firstEagle",
			"fewestPutts",
		]);
	});
});

describe("indexChange", () => {
	const rows = (diffs: (number | null)[]) =>
		diffs.map((differential, i) => ({ _id: `r${i}`, differential }));

	it("gives the index before and after the newest round", () => {
		// Before: 20, 18, 16 (best minus 2); after, four: best minus 1.
		const history = rows([10, 16, 18, 20]);
		expect(indexChange(history, "r0")).toEqual({
			before: 14,
			after: 9,
			counts: true,
		});
	});

	it("says when the round's differential does not count", () => {
		expect(indexChange(rows([30, 16, 18, 20]), "r0")).toEqual({
			before: 14,
			after: 15,
			counts: false,
		});
	});

	it("reads an older round against the rounds before it", () => {
		expect(indexChange(rows([5, 10, 16, 18, 20]), "r1")?.before).toBe(14);
	});

	it("is null without a differential or the round", () => {
		expect(indexChange(rows([null, 16]), "r0")).toBeNull();
		expect(indexChange(rows([12]), "missing")).toBeNull();
	});

	it("windows the newest 20 rounds before dropping rounds without one, like Stats", () => {
		// 19 rounds without a differential push the old 0s out of the window.
		const history = rows([10, ...Array(19).fill(null), 0, 0, 0, 0]);
		expect(indexChange(history, "r0")).toMatchObject({
			before: null,
			after: null,
		});
	});

	it("has no before index below three differentials", () => {
		expect(indexChange(rows([12, 14, 16]), "r0")).toEqual({
			before: null,
			after: 10,
			counts: true,
		});
	});
});

describe("canQualify", () => {
	const ok = { holeCount: 18, rated: true, ownBall: true, simulated: false };
	it("needs 9 or 18 rated holes with the owner's own ball, for real", () => {
		expect(canQualify(ok)).toBe(true);
		expect(canQualify({ ...ok, holeCount: 9 })).toBe(true);
		expect(canQualify({ ...ok, holeCount: 12 })).toBe(false);
		expect(canQualify({ ...ok, rated: false })).toBe(false);
		expect(canQualify({ ...ok, ownBall: false })).toBe(false);
		expect(canQualify({ ...ok, simulated: true })).toBe(false);
	});
});

describe("cleanMarker", () => {
	it("trims and collapses spaces, and refuses empty or long names", () => {
		expect(cleanMarker("  Jan   de Vries ")).toBe("Jan de Vries");
		expect(cleanMarker("   ")).toBeNull();
		expect(cleanMarker("x".repeat(MARKER_NAME_MAX))).toHaveLength(
			MARKER_NAME_MAX,
		);
		expect(cleanMarker("x".repeat(MARKER_NAME_MAX + 1))).toBeNull();
	});
});

describe("qualifyingLines", () => {
	it("lists the card's holes in order, with their printed numbers", () => {
		const holes = [
			{ ref: "10", par: 4 },
			{ ref: "(11)", par: 3 },
		];
		expect(
			qualifyingLines(
				holes,
				[
					{ strokes: 5, played: true },
					{ strokes: null, played: true },
				],
				(ref) => ref.replace(/[()]/g, ""),
			),
		).toEqual([
			{ key: "0", hole: "10", pass: 1, par: 4, strokes: 5, unplayed: false },
			{ key: "1", hole: "11", pass: 1, par: 3, strokes: null, unplayed: false },
		]);
	});

	it("marks a loop's second pass and holes without a result", () => {
		const holes = [
			{ ref: "1", par: 4 },
			{ ref: "2", par: 3 },
			{ ref: "1", par: 4 },
		];
		const lines = qualifyingLines(
			holes,
			[
				{ strokes: 4, played: true },
				{ strokes: null, played: false },
			],
			(ref) => ref,
		);
		expect(lines.map((l) => [l.key, l.pass, l.unplayed])).toEqual([
			["0", 1, false],
			["1", 1, true],
			["2", 2, true],
		]);
	});
});
