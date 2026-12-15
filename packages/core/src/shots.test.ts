import { describe, expect, it } from "vitest";
import { effectiveBag, suggestClub } from "./club-suggest";
import {
	clubDistances,
	LEARNED_MIN_SHOTS,
	learnedBag,
	type MarkedShot,
	shotDistances,
} from "./shots";

// ~111 m per 0.001° latitude.
const at = (dLat: number) => ({ lat: 52 + dLat, lng: 5.9 });
const shot = (
	holeIndex: number,
	dLat: number,
	markedAt: number,
	club?: string,
	roundId = "r1",
): MarkedShot => ({ roundId, holeIndex, position: at(dLat), club, markedAt });

describe("shotDistances", () => {
	it("measures each shot to the next one on the same hole", () => {
		const d = shotDistances([
			shot(0, 0, 1, "Driver"),
			shot(0, 0.002, 2, "7i"),
			shot(0, 0.0033, 3, "PW"),
		]);
		expect(d.map((x) => Math.round(x.meters))).toEqual([222, 145]);
		expect(d.map((x) => x.shot.club)).toEqual(["Driver", "7i"]);
	});

	it("never measures across holes or rounds, and sorts by time", () => {
		const d = shotDistances([
			shot(0, 0.002, 2, "7i"),
			shot(0, 0, 1, "Driver"),
			shot(1, 0.01, 3, "Driver"),
			shot(0, 0.005, 4, "Driver", "r2"),
		]);
		expect(d).toHaveLength(1);
		expect(d[0].shot.club).toBe("Driver");
	});
});

describe("clubDistances", () => {
	it("aggregates per club, longest first, skipping unlabeled and outliers", () => {
		const result = clubDistances([
			shot(0, 0, 1, "Driver"),
			shot(0, 0.002, 2, "7i"), // driver 222
			shot(0, 0.0033, 3), // 7i 145
			shot(1, 0, 4, "Driver"),
			shot(1, 0.0021, 5), // driver 234
			shot(2, 0, 6, "PW"),
			shot(2, 0.0001, 7), // PW 11 m: too short, ignored
			shot(3, 0, 8),
			shot(3, 0.001, 9), // no club: ignored
		]);
		expect(result.map((r) => r.club)).toEqual(["Driver", "7i"]);
		expect(result[0]).toMatchObject({ shots: 2, medianMeters: 228 });
		expect(result[1]).toMatchObject({ shots: 1, medianMeters: 145 });
	});
});

/** `n` 7i shots of `meters` each (one per hole, each to a following mark). */
const sevens = (meters: number[]) =>
	meters.flatMap((m, i) => [
		shot(i, 0, i * 2, "7i"),
		shot(i, m / 111_000, i * 2 + 1),
	]);

describe("typical range", () => {
	it("is the middle half of the shots", () => {
		const [d] = clubDistances(sevens([120, 140, 145, 150, 190]));
		expect(d.lowMeters).toBe(140);
		expect(d.highMeters).toBe(150);
	});
});

describe("learnedBag", () => {
	const bag = [
		{ name: "7i", carryMeters: 150 },
		{ name: "PW", carryMeters: 120 },
	];
	it("uses the learned median once a club has enough shots", () => {
		const shots = sevens([135, 140, 145].slice(0, LEARNED_MIN_SHOTS));
		expect(learnedBag(bag, shots)).toEqual([
			{ name: "7i", carryMeters: 150, totalMeters: 140 },
			{ name: "PW", carryMeters: 120 },
		]);
	});
	it("prefers measured total over entered total, then carry for advice", () => {
		const entered = [
			{ name: "7i", carryMeters: 150, totalMeters: 165 },
			{ name: "6i", carryMeters: 160 },
		];
		expect(
			suggestClub(learnedBag(entered, sevens([135, 140])), 165)?.name,
		).toBe("7i");
		const measured = learnedBag(entered, sevens([135, 140, 145]));
		expect(suggestClub(measured, 165)?.name).toBe("6i");
		expect(suggestClub(measured, 140)).toEqual({
			name: "7i",
			carryMeters: 150,
			totalMeters: 140,
		});
		expect(entered[0].totalMeters).toBe(165);
	});
	it("keeps the bag distance below the threshold", () => {
		expect(learnedBag(bag, sevens([135, 140]))[0].carryMeters).toBe(150);
	});
	it("still overrides a sparse bag filled with defaults", () => {
		const filled = effectiveBag([{ name: "7i", carryMeters: 150 }]);
		const learned = learnedBag(filled, sevens([135, 140, 145]));
		expect(learned.find((c) => c.name === "7i")?.totalMeters).toBe(140);
		expect(learned.find((c) => c.name === "Driver")?.carryMeters).toBe(230);
	});
});
