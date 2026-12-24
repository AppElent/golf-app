import { describe, expect, it } from "vitest";
import {
	applyHoleChanges,
	CODE_ALPHABET,
	type CompetitionHole,
	codeFromBytes,
	competitionPlayingHandicap,
	countbackSegments,
	formatCode,
	formatPosition,
	type HoleResult,
	isValidDay,
	isValidKey,
	isValidResult,
	keyFromBytes,
	keyFromFragment,
	nextHoleIndex,
	normalizeCode,
	playerStanding,
	playOrder,
	rankStandings,
	scoreLink,
	validHoleChanges,
} from "./competition";

/** 18 holes, par 4, stroke index 1–18 in order. */
const HOLES: CompetitionHole[] = Array.from({ length: 18 }, (_, i) => ({
	ref: String(i + 1),
	par: 4,
	strokeIndex: i + 1,
}));

const card = (values: HoleResult[]): HoleResult[] => [
	...values,
	...Array<HoleResult>(18 - values.length).fill(null),
];

describe("codes", () => {
	it("has 32 symbols without look-alikes", () => {
		expect(CODE_ALPHABET).toHaveLength(32);
		for (const ch of "01IO") expect(CODE_ALPHABET).not.toContain(ch);
	});

	it("maps bytes onto the alphabet", () => {
		expect(codeFromBytes([0, 1, 31, 32, 255, 100])).toBe("23Z2Z6");
	});

	it("normalizes what people type", () => {
		expect(normalizeCode("k7m 4qp")).toBe("K7M4QP");
		expect(normalizeCode("K7M-4QP")).toBe("K7M4QP");
		expect(normalizeCode("K7M4Q")).toBeNull();
		expect(normalizeCode("K7M4QO")).toBeNull();
		expect(normalizeCode("K7M4Q1")).toBeNull();
	});

	it("formats in two groups", () => {
		expect(formatCode("K7M4QP")).toBe("K7M 4QP");
	});
});

describe("keys", () => {
	it("is 32 hex characters", () => {
		const key = keyFromBytes(Array.from({ length: 16 }, (_, i) => i * 16 + 1));
		expect(key).toHaveLength(32);
		expect(isValidKey(key)).toBe(true);
		expect(isValidKey("xyz")).toBe(false);
	});

	it("travels in the fragment", () => {
		const key = "0123456789abcdef0123456789abcdef";
		const link = scoreLink("https://fairway.appelent.nl", "K7M4QP", key);
		expect(link).toBe(
			`https://fairway.appelent.nl/live/K7M4QP/score#key=${key}`,
		);
		expect(keyFromFragment(new URL(link).hash)).toBe(key);
		expect(keyFromFragment("#key=short")).toBeNull();
		expect(keyFromFragment("")).toBeNull();
	});
});

describe("results", () => {
	it("accepts strokes, a pick-up and a cleared hole", () => {
		expect(isValidResult(4)).toBe(true);
		expect(isValidResult("nr")).toBe(true);
		expect(isValidResult(null)).toBe(true);
		expect(isValidResult(0)).toBe(false);
		expect(isValidResult(21)).toBe(false);
		expect(isValidResult(3.5)).toBe(false);
	});
});

describe("competitionPlayingHandicap", () => {
	it("uses the tee and the holes' par", () => {
		const tee = { name: "Geel", courseRating: 72, slopeRating: 113 };
		expect(competitionPlayingHandicap(18, tee, HOLES)).toBe(18);
		expect(competitionPlayingHandicap(undefined, tee, HOLES)).toBeUndefined();
	});
});

describe("playerStanding", () => {
	it("Stableford net: points and points against handicap", () => {
		// Handicap 18: a stroke on every hole; a 5 is net par, 2 points.
		const s = playerStanding("stableford", "net", HOLES, {
			playingHandicap: 18,
			results: card([5, 4, 6, "nr"]),
		});
		expect(s.thru).toBe(4);
		expect(s.total).toBe(2 + 3 + 1 + 0);
		expect(s.relative).toBe(6 - 8);
	});

	it("Stableford gross ignores the handicap", () => {
		const s = playerStanding("stableford", "gross", HOLES, {
			playingHandicap: 18,
			results: card([5, 4]),
		});
		expect(s.total).toBe(1 + 2);
	});

	it("strokeplay net: to net par, a pick-up is net double bogey", () => {
		const s = playerStanding("stroke", "net", HOLES, {
			playingHandicap: 18,
			results: card([5, 4, "nr"]),
		});
		// 5 on a net 5 = 0; 4 = −1; pick-up = net double = +2.
		expect(s.relative).toBe(1);
		expect(s.total).toBe(5 + 4 + 7);
	});

	it("strokeplay gross to par", () => {
		const s = playerStanding("stroke", "gross", HOLES, {
			results: card([5, 3]),
		});
		expect(s.relative).toBe(0);
		expect(s.total).toBe(8);
	});

	it("a player without a handicap plays off scratch in net", () => {
		const s = playerStanding("stableford", "net", HOLES, {
			results: card([4]),
		});
		expect(s.total).toBe(2);
	});

	it("counts back over the last 9, 6, 3 and 1 holes of the card", () => {
		const results = HOLES.map((_, i) => (i >= 17 ? 3 : 4));
		const s = playerStanding("stableford", "gross", HOLES, { results });
		expect(s.countback).toEqual([19, 13, 7, 3]);
	});

	it("uses shorter segments on 9 holes", () => {
		expect(countbackSegments(9)).toEqual([6, 3, 1]);
		expect(countbackSegments(18)).toEqual([9, 6, 3, 1]);
	});
});

describe("rankStandings", () => {
	const standing = (results: HoleResult[], hcp?: number) =>
		playerStanding("stableford", "net", HOLES, {
			playingHandicap: hcp,
			results,
		});

	it("ranks by score against handicap, so flights on different holes compare", () => {
		// A: 3 holes, 7 points (+1). B: 10 holes, 20 points (0).
		const a = standing(card([5, 4, 5]), 18);
		const b = standing(card(Array(10).fill(5)), 18);
		const ranked = rankStandings("stableford", 18, [
			{ entry: "B", standing: b },
			{ entry: "A", standing: a },
		]);
		expect(ranked.map((r) => r.entry)).toEqual(["A", "B"]);
	});

	it("shares a position while players are level and not finished", () => {
		const a = standing(card([5]), 18);
		const b = standing(card([5]), 18);
		const c = standing(card([7]), 18);
		const ranked = rankStandings("stableford", 18, [
			{ entry: "A", standing: a },
			{ entry: "B", standing: b },
			{ entry: "C", standing: c },
		]);
		expect(ranked.map(formatPosition)).toEqual(["T1", "T1", "3"]);
	});

	it("splits a finished tie by countback", () => {
		// Same 36 points; B is better over the last 9.
		const a = standing(
			HOLES.map((_, i) => (i < 9 ? 4 : 6)),
			18,
		);
		const b = standing(
			HOLES.map((_, i) => (i < 9 ? 6 : 4)),
			18,
		);
		expect(a.total).toBe(b.total);
		const ranked = rankStandings("stableford", 18, [
			{ entry: "A", standing: a },
			{ entry: "B", standing: b },
		]);
		expect(ranked.map((r) => r.entry)).toEqual(["B", "A"]);
		expect(ranked.map(formatPosition)).toEqual(["1", "2"]);
	});

	it("strokeplay: lower is better, countback too", () => {
		const s = (results: HoleResult[]) =>
			playerStanding("stroke", "gross", HOLES, { results });
		const a = s(HOLES.map((_, i) => (i < 9 ? 4 : 5)));
		const b = s(HOLES.map((_, i) => (i < 9 ? 5 : 4)));
		const c = s(HOLES.map(() => 6));
		const ranked = rankStandings("stroke", 18, [
			{ entry: "C", standing: c },
			{ entry: "A", standing: a },
			{ entry: "B", standing: b },
		]);
		expect(ranked.map((r) => r.entry)).toEqual(["B", "A", "C"]);
	});

	it("a full tie after countback stays shared", () => {
		const a = standing(
			HOLES.map(() => 5),
			18,
		);
		const b = standing(
			HOLES.map(() => 5),
			18,
		);
		const ranked = rankStandings("stableford", 18, [
			{ entry: "A", standing: a },
			{ entry: "B", standing: b },
		]);
		expect(ranked.map(formatPosition)).toEqual(["T1", "T1"]);
	});

	it("puts players who have not started last, without a position", () => {
		const a = standing(card([]), 18);
		const b = standing(card([8]), 18);
		const ranked = rankStandings("stableford", 18, [
			{ entry: "A", standing: a },
			{ entry: "B", standing: b },
		]);
		expect(ranked.map((r) => [r.entry, formatPosition(r)])).toEqual([
			["B", "1"],
			["A", "–"],
		]);
	});

	it("handles a shotgun start: holes 10–12 played rank like any other three", () => {
		const shotgun: HoleResult[] = HOLES.map((_, i) =>
			i >= 9 && i < 12 ? 5 : null,
		);
		const early = standing(card([5, 5, 6]), 18);
		const late = standing(shotgun, 18);
		const ranked = rankStandings("stableford", 18, [
			{ entry: "early", standing: early },
			{ entry: "late", standing: late },
		]);
		expect(ranked[0].entry).toBe("late");
		expect(late.relative).toBe(0);
	});
});

describe("play order", () => {
	it("starts at the start hole and wraps", () => {
		expect(playOrder(16, 18).slice(0, 4)).toEqual([16, 17, 0, 1]);
	});

	it("finds the next hole without a result for every player", () => {
		const players = [{ results: card([4, 4]) }, { results: card([4, null]) }];
		expect(nextHoleIndex(0, 18, players)).toBe(1);
		const done = [{ results: HOLES.map(() => 4) }];
		expect(nextHoleIndex(5, 18, done)).toBe(5);
	});
});

describe("rankStandings countback is independent of order (review)", () => {
	const holes18 = Array.from({ length: 18 }, (_, i) => ({
		ref: String(i + 1),
		par: 4,
		strokeIndex: i + 1,
	}));
	const finished = (backNine: number) => ({
		thru: 18,
		relative: 0,
		total: 36,
		countback: [backNine, 12, 6, 2],
	});
	const partial = { thru: 1, relative: 0, total: 2, countback: [0, 0, 0, 0] };
	it("splits a level score by countback only when all on it finished", () => {
		const a = { entry: "a", standing: finished(20) };
		const b = { entry: "b", standing: finished(18) };
		const c = { entry: "c", standing: partial };
		const orders = [
			[a, b, c],
			[c, b, a],
			[b, c, a],
			[a, c, b],
		];
		for (const order of orders) {
			const ranked = rankStandings("stableford", holes18.length, order);
			expect(ranked.map((r) => formatPosition(r))).toEqual(["T1", "T1", "T1"]);
		}
		const done = rankStandings("stableford", 18, [b, a]);
		expect(done.map((r) => [r.entry, formatPosition(r)])).toEqual([
			["a", "1"],
			["b", "2"],
		]);
	});
});

describe("applyHoleChanges", () => {
	it("changes only the players named, against what is saved now", () => {
		expect(applyHoleChanges([4, 5, null], [{ player: 0, result: 3 }])).toEqual([
			3,
			5,
			null,
		]);
		// A correction to "not played" stays: nobody named that player.
		expect(applyHoleChanges([4, null], [{ player: 0, result: 5 }])).toEqual([
			5,
			null,
		]);
		expect(applyHoleChanges([4, "nr"], [{ player: 1, result: null }])).toEqual([
			4,
			null,
		]);
	});

	it("fills an accepted par only where the hole is still empty", () => {
		expect(
			applyHoleChanges(
				[null, 6],
				[
					{ player: 0, result: 4, ifEmpty: true },
					{ player: 1, result: 4, ifEmpty: true },
				],
			),
		).toEqual([4, 6]);
	});
});

describe("validHoleChanges", () => {
	it("takes each player once, in range, with a valid result", () => {
		expect(validHoleChanges([{ player: 0, result: 4 }], 2)).toBe(true);
		expect(validHoleChanges([], 2)).toBe(true);
		expect(validHoleChanges([{ player: 2, result: 4 }], 2)).toBe(false);
		expect(validHoleChanges([{ player: 0.5, result: 4 }], 2)).toBe(false);
		expect(
			validHoleChanges(
				[
					{ player: 0, result: 4 },
					{ player: 0, result: 5 },
				],
				2,
			),
		).toBe(false);
		expect(validHoleChanges([{ player: 0, result: 0 }], 2)).toBe(false);
	});
});

describe("isValidDay", () => {
	it("accepts real days only", () => {
		expect(isValidDay("2026-12-26")).toBe(true);
		expect(isValidDay("2028-02-29")).toBe(true);
		expect(isValidDay("2026-02-31")).toBe(false);
		expect(isValidDay("2026-2-3")).toBe(false);
	});
});
